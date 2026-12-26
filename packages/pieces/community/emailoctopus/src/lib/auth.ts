import { AppConnectionType, PieceAuth } from '@activepieces/pieces-framework';

import { emailOctopusApi } from './common/api';

export const emailOctopusAuth = PieceAuth.SecretText({
	displayName: 'API Key',
	description: `To get your API key:
1. Log in to EmailOctopus and open **Developer > API keys** (https://dashboard.emailoctopus.com/developer/api-keys).
2. Click **Add key**, name it and click **Create**.
3. Copy the key: it is shown only once.

Legacy (v1) keys do not work; create a new key.`,
	required: true,
	validate: async ({ auth }) => {
		try {
			await emailOctopusApi.listLists({
				auth: { type: AppConnectionType.SECRET_TEXT, secret_text: auth },
			});
			return { valid: true };
		} catch {
			return { valid: false, error: 'Invalid API key.' };
		}
	},
});
