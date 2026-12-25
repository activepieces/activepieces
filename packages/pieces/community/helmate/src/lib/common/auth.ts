import { PieceAuth } from '@activepieces/pieces-framework';

export const helmateAuth = PieceAuth.SecretText({
	displayName: 'API Key',
	description:
		'Create a key in Helmate: Profile → API keys. Starts with `hlm_`. Docs: https://helmate.ai/en/api',
	required: true,
});
