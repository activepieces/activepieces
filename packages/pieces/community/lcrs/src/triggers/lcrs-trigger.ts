// Déclencheurs webhook de la pièce lcrs.fr (015, T045, R4, R9, R13, contracts/connectors.md
// § Déclencheurs) : un webhook de lcrs.fr par flux publié, abonné à un seul événement.
//
// - `onEnable` : supprime d'abord l'abonnement encore gardé (`404` = succès), puis
//   `POST /webhooks` avec `context.webhookUrl` ; identifiant et secret gardés dans `context.store`.
//   Un refus (limite de l'offre, portée en lecture seule) fait échouer la publication avec le
//   message de l'API ; une adresse refusée (pas en https, pas publique) ajoute l'explication de
//   l'instance auto-hébergée.
// - `onDisable` (arrêt, suppression, et avant chaque republication) : `DELETE /webhooks/{id}`,
//   `404` = succès.
// - `run` : signature vérifiée sur le corps brut (`context.payload.rawBody`) ; envoi faux ou
//   périmé, `webhook.test` et type étranger : `[]`, le flux ne s'exécute pas.
// - `sampleData` statique (un déclencheur webhook ne se teste pas par un appel de l'API, R9).
import { createTrigger, Property, TriggerStrategy, type InputPropertyMap } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { headerValue, HttpMethod, LcrsApiError, lcrsRequest } from '../common/client';
import { acceptsEvent, fictitiousEvent, flattenEvent, type TriggerDefinition } from '../common/event';
import { bytesOf, SIGNATURE_HEADER, verifySignature } from '../common/signature';

export const THRESHOLD_EVENT = 'link.click_threshold';
export const THRESHOLD_MIN = 1;
export const THRESHOLD_MAX = 100000000;
const LABEL_MAX_LENGTH = 100;

/** Clé de `context.store` : abonnement du flux. */
export const STORE_KEY = 'lcrs_webhook';

/** Codes du détail `url` d'un `422` qui refusent l'adresse d'abonnement (`EndpointGuard`, 012). */
export const SUBSCRIBE_URL_CODES: readonly string[] = ['url_not_https', 'url_not_public'];

/** Phrase ajoutée au refus de l'adresse (`shared/errors.json` : subscribe_url_refused, en français). */
export const SUBSCRIBE_URL_HINT =
	'Une instance auto-hébergée doit être joignable depuis Internet en https pour les déclencheurs ; les actions fonctionnent sans cela.';

export const THRESHOLD_MESSAGE = 'Le seuil doit être un nombre entier de 1 à 100 000 000.';

export interface StoredWebhook {
	webhookId: string;
	secret: string;
}

/** Libellé du webhook : « Activepieces — New Link », 100 caractères au plus. */
export function webhookLabel(trigger: TriggerDefinition): string {
	return `Activepieces — ${trigger.name}`.slice(0, LABEL_MAX_LENGTH);
}

/** Seuil saisi : entier de 1 à 100 000 000 (bornes de la 012), refusé avant tout appel sinon. */
export function thresholdOf(value: unknown): number {
	const number = typeof value === 'number' ? value : Number(String(value ?? '').trim() || Number.NaN);
	if (!Number.isInteger(number) || number < THRESHOLD_MIN || number > THRESHOLD_MAX) {
		throw new Error(THRESHOLD_MESSAGE);
	}
	return number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Refus de l'abonnement : explication de l'instance auto-hébergée quand l'adresse est refusée. */
export function subscribeError(error: unknown): unknown {
	if (
		error instanceof LcrsApiError &&
		error.status === 422 &&
		Array.isArray(error.details) &&
		error.details.some((d) => isRecord(d) && d['field'] === 'url' && SUBSCRIBE_URL_CODES.includes(String(d['code'])))
	) {
		const apiMessage = `${error.apiMessage} ${SUBSCRIBE_URL_HINT}`;
		return new LcrsApiError(error.message.replace(error.apiMessage, apiMessage), error.status, error.code, error.kind, apiMessage, error.details);
	}
	return error;
}

/** Supprime l'abonnement `id` ; `404` (déjà supprimé) compte comme un succès. */
async function unsubscribe(auth: unknown, id: string): Promise<void> {
	try {
		await lcrsRequest({ auth, method: HttpMethod.DELETE, path: `/webhooks/${encodeURIComponent(id)}` });
	} catch (error) {
		if (!(error instanceof LcrsApiError && error.status === 404)) {
			throw error;
		}
	}
}

function parse(bytes: Buffer): unknown {
	try {
		return JSON.parse(bytes.toString('utf8'));
	} catch {
		return undefined;
	}
}

/** Déclencheur webhook pour un événement de `operations.json`. */
export function lcrsTrigger(trigger: TriggerDefinition) {
	const withThreshold = trigger.event === THRESHOLD_EVENT;
	const props: InputPropertyMap = withThreshold
		? {
				threshold: Property.Number({
					displayName: 'Threshold',
					description: 'Number of clicks (1 to 100,000,000) that triggers the scenario.',
					required: true,
				}),
			}
		: {};

	return createTrigger({
		auth: lcrsAuth,
		name: trigger.key,
		displayName: trigger.name,
		description: trigger.description,
		type: TriggerStrategy.WEBHOOK,
		props,
		sampleData: flattenEvent(fictitiousEvent(trigger.event)),
		async onEnable(context) {
			const body: Record<string, unknown> = {
				url: context.webhookUrl,
				label: webhookLabel(trigger),
				events: [trigger.event],
			};
			if (withThreshold) {
				body['click_thresholds'] = [thresholdOf((context.propsValue as Record<string, unknown>)['threshold'])];
			}
			const previous = await context.store.get<StoredWebhook>(STORE_KEY);
			if (previous !== null && previous !== undefined) {
				await unsubscribe(context.auth, previous.webhookId);
				await context.store.delete(STORE_KEY);
			}
			let created: { id: string; secret: string };
			try {
				created = (await lcrsRequest<{ id: string; secret: string }>({ auth: context.auth, method: HttpMethod.POST, path: '/webhooks', body })).body;
			} catch (error) {
				throw subscribeError(error);
			}
			await context.store.put<StoredWebhook>(STORE_KEY, { webhookId: created.id, secret: created.secret });
		},
		async onDisable(context) {
			const stored = await context.store.get<StoredWebhook>(STORE_KEY);
			if (stored === null || stored === undefined) {
				return;
			}
			await unsubscribe(context.auth, stored.webhookId);
			await context.store.delete(STORE_KEY);
		},
		async run(context) {
			const stored = await context.store.get<StoredWebhook>(STORE_KEY);
			const check = verifySignature({
				rawBody: bytesOf(context.payload.rawBody),
				header: headerValue(context.payload.headers, SIGNATURE_HEADER),
				secret: stored?.secret,
			});
			if (!check.valid) {
				return [];
			}
			const event = parse(bytesOf(context.payload.rawBody) as Buffer);
			return acceptsEvent(event, trigger.event) ? [flattenEvent(event)] : [];
		},
	});
}
