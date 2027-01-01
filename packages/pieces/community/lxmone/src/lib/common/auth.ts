import { PieceAuth } from '@activepieces/pieces-framework';
import { lxmoneClient } from './client';

export const lxmoneAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your lxmone.xyz API key:
1. Sign in to [lxmone.xyz](https://lxmone.xyz/register) and open your API keys page.
2. Create an API key and copy it.
3. Paste the key below. Validation uses a zero-billable \`GET /v1/models\` request.`,
  required: true,
  validate: async ({ auth }) => lxmoneClient.validateApiKey(auth),
});
