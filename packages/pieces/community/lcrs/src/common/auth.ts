// Connexion par clé API (015, T028, research R3) : `PieceAuth.SecretText`, validée sur
// `GET /api-keys/current` avec le message de l'API, libellée du nom du workspace.
import { PieceAuth } from '@activepieces/pieces-framework';
import { apiKeyOf, getCurrentApiKey, LcrsApiError } from './client';

export const AUTH_DESCRIPTION = 'Create a key in lcrs.fr → your workspace → Integrations: https://lcrs.fr/';

/** Étape suivante d'une clé refusée (`401`, SC-005), ajoutée au message de l'API. */
export const INVALID_KEY_HINT = 'Créez une clé dans lcrs.fr → votre workspace → Intégrations, puis collez-la ici.';

/** Validation de la clé : le refus montre le message de l'API (clé révoquée, compte suspendu…). */
export async function validateApiKey({ auth }: { auth: unknown }): Promise<{ valid: true } | { valid: false; error: string }> {
	try {
		if (apiKeyOf(auth) === '') {
			return { valid: false, error: 'Collez une clé API lcrs.fr.' };
		}
		await getCurrentApiKey(auth);
		return { valid: true };
	} catch (error) {
		if (!(error instanceof LcrsApiError)) {
			return { valid: false, error: String(error) };
		}
		return { valid: false, error: error.status === 401 ? `${error.apiMessage} ${INVALID_KEY_HINT}` : error.apiMessage };
	}
}

/** Libellé de la connexion : nom du workspace de la clé ; jamais d'erreur levée (best-effort). */
export async function connectionIdentifier({ auth }: { auth: unknown }): Promise<string | undefined> {
	try {
		const name = (await getCurrentApiKey(auth)).workspace?.name;
		return typeof name === 'string' && name.trim() !== '' ? name : undefined;
	} catch {
		return undefined;
	}
}

// Objet passé par variable : `getConnectionIdentifier` est connu du framework du monorepo
// (0.44 et suivants) mais pas encore des versions publiées sur npm (0.32), qui l'ignorent.
const options = {
	displayName: 'API key',
	description: AUTH_DESCRIPTION,
	required: true as const,
	validate: validateApiKey,
	getConnectionIdentifier: connectionIdentifier,
};

export const lcrsAuth = PieceAuth.SecretText(options);
