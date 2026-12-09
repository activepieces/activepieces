// Action « Create Short Link » (015, T028, contracts/connectors.md § Actions) : `POST /links` avec
// `Idempotency-Key` (R14). Au rejeu, l'API rend la réponse d'origine telle quelle : la pièce relit
// le lien et rend son état actuel ; lien supprimé depuis : erreur qui demande une clé unique.
import { createAction, Property } from '@activepieces/pieces-framework';
import { lcrsAuth } from '../common/auth';
import { headerValue, HttpMethod, LcrsApiError, lcrsRequest } from '../common/client';
import { buildCreateLinkRequest, flattenLink, type CreateLinkValues, type FlatLink } from '../common/link';
import { utmProp } from '../common/link-props';
import { domainDropdown } from '../common/props';

/** Message du rejeu d'un lien supprimé depuis sa création (`shared/operations.json`). */
export const REPLAY_DELETED_MESSAGE =
	'Le lien créé avec ces valeurs a été supprimé : associez une clé anti-doublon unique pour en créer un nouveau.';

/** Champs de la création, repris par Find or Create Link. */
export const createLinkProps = {
	destination_url: Property.ShortText({
		displayName: 'Destination URL',
		description: 'Full http or https address the short link redirects to.',
		required: true,
	}),
	slug: Property.ShortText({
		displayName: 'Slug',
		description: 'Custom end of the short link (lcrs.fr/<slug>). Left empty, a random slug is chosen.',
		required: false,
	}),
	domain: domainDropdown,
	title: Property.ShortText({
		displayName: 'Title',
		description: 'Title shown in lcrs.fr (100 characters at most).',
		required: false,
	}),
	tags: Property.LongText({
		displayName: 'Tags',
		description: 'Key and value pairs, one key=value per line. Keys: lowercase letters, digits, - and _.',
		required: false,
	}),
	utm_source: utmProp('source'),
	utm_medium: utmProp('medium'),
	utm_campaign: utmProp('campaign'),
	utm_term: utmProp('term'),
	utm_content: utmProp('content'),
	expires_at: Property.DateTime({
		displayName: 'Expires at',
		description: 'Date and time with a time zone (ISO 8601), converted to UTC.',
		required: false,
	}),
	delete_on_expiry: Property.Checkbox({
		displayName: 'Delete on expiry',
		description: 'Deletes the link when it expires (yes by default).',
		required: false,
		defaultValue: true,
	}),
	dedupe_key: Property.ShortText({
		displayName: 'Dedupe key',
		description:
			'Map a unique ID from your source (row ID, post ID). Left empty, identical values within 30 days return the same link.',
		required: false,
	}),
};

/** Création (`POST /links`) et, au rejeu, relecture du lien. */
export async function createLink(auth: unknown, values: CreateLinkValues): Promise<FlatLink & { replayed: boolean }> {
	const { body, idempotencyKey } = buildCreateLinkRequest(values);
	const created = await lcrsRequest<{ id?: string }>({
		auth,
		method: HttpMethod.POST,
		path: '/links',
		body,
		headers: { 'Idempotency-Key': idempotencyKey },
	});
	if (headerValue(created.headers, 'Idempotent-Replayed') !== 'true') {
		return { ...flattenLink(created.body), replayed: false };
	}
	try {
		const current = await lcrsRequest({
			auth,
			method: HttpMethod.GET,
			path: `/links/${encodeURIComponent(String(created.body.id))}`,
		});
		return { ...flattenLink(current.body), replayed: true };
	} catch (error) {
		if (error instanceof LcrsApiError && error.status === 404) {
			throw new LcrsApiError(REPLAY_DELETED_MESSAGE, 404, 'not_found', 'not_found', REPLAY_DELETED_MESSAGE);
		}
		throw error;
	}
}

export const createShortLink = createAction({
	auth: lcrsAuth,
	name: 'create_short_link',
	displayName: 'Create Short Link',
	description: 'Creates a short link, with its tags, UTM parameters and domain.',
	props: createLinkProps,
	async run(context): Promise<FlatLink & { replayed: boolean }> {
		return createLink(context.auth, context.propsValue);
	},
});
