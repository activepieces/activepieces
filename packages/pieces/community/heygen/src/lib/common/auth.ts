import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { heygenApiCall } from './client';
import { heygenErrors } from './errors';

export const heygenAuth = PieceAuth.SecretText({
	displayName: 'API Key',
	description: `To get your API key:
1. Open [platform.heygen.com/api-keys](https://platform.heygen.com/api-keys) and sign in.
2. Create a key and copy it.
3. Paste it below.`,
	required: true,
	validate: async ({ auth }) => {
		try {
			await heygenApiCall({
				apiKey: auth as string,
				method: HttpMethod.GET,
				resourceUri: '/api_keys/self',
				apiVersion: 'v3',
			});
			return { valid: true };
		} catch (error) {
			return {
				valid: false,
				error:
					heygenErrors.statusOf(error) === 401
						? 'Invalid API Key.'
						: 'HeyGen could not check the API key right now. Try again in a minute.',
			};
		}
	},
});
