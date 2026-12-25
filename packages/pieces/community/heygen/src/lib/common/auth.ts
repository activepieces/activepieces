import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { heygenApiCall } from './client';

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
				resourceUri: '/users/me',
				apiVersion: 'v3',
			});
			return { valid: true };
		} catch {
			return {
				valid: false,
				error: 'Invalid API Key.',
			};
		}
	},
});
