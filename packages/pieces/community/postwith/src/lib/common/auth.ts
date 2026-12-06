import { PieceAuth } from '@activepieces/pieces-framework';
import { listAccounts } from './client';

export const postwithAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `
**How to get your Postwith API key:**

1. Sign in to Postwith at https://postwith.app.
2. Open **Settings > Developers** and make an API key. It starts with \`pwk_\` and is shown once.
3. Paste it below.

The key reaches the accounts connected in that Postwith workspace. API docs: https://postwith.app/docs/api/`,
  required: true,
  validate: async ({ auth }) => {
    const key = auth.trim();
    if (!key.startsWith('pwk_')) {
      return {
        valid: false,
        error: 'Postwith API keys start with pwk_. Make one in Postwith under Settings > Developers.',
      };
    }
    try {
      await listAccounts(key);
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Postwith could not check the API key.',
      };
    }
  },
});
