import { PieceAuth } from '@activepieces/pieces-framework';
import { stalkchainApi } from './common/client';

export const stalkchainAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:
1. Sign in to the [StalkChain Data dashboard](https://data.stalkchain.com/dashboard)
2. Create a new API key
3. Copy the key (it starts with \`sc_\`) and paste it here`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await stalkchainApi.getAccount({ apiKey: auth });
      return { valid: true };
    } catch {
      return { valid: false, error: 'Invalid API key. Please check your StalkChain API key.' };
    }
  },
});
