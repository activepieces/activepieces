import { PieceAuth } from '@activepieces/pieces-framework';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';

export const PROSPER_SOCIAL_API = 'https://prosper-social.com/api/v1';

export const prosperSocialAuth = PieceAuth.SecretText({
	displayName: 'API Key',
	description: `To get your API key:
1. Sign in to Prosper Social.
2. Open **Studio** and select **API**.
3. Create a key with **write** access and copy it (it is shown only once).`,
	required: true,
	validate: async ({ auth }) => {
		const raw: unknown = auth;
		const apiKey =
			typeof raw === 'string'
				? raw
				: typeof raw === 'object' && raw !== null && typeof (raw as { secret_text?: unknown }).secret_text === 'string'
					? (raw as { secret_text: string }).secret_text
					: '';
		if (apiKey === '') {
			return { valid: false, error: 'Enter your Prosper Social API key.' };
		}
		try {
			await httpClient.sendRequest({
				method: HttpMethod.GET,
				url: `${PROSPER_SOCIAL_API}/me`,
				authentication: { type: AuthenticationType.BEARER_TOKEN, token: apiKey },
			});
			return { valid: true };
		} catch {
			return { valid: false, error: 'Invalid API key, or Prosper Social could not be reached. Check the key in Studio > API.' };
		}
	},
});
