import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { robinreachApi } from './common/client';

export const robinreachAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `1. Sign in to RobinReach and open **Integrations**.
2. Create an API key and copy it.
3. Paste it here.

API keys need the Bloom, Thrive or Scale plan. A master key reaches every brand; a brand key reaches one.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await robinreachApi.call({ apiKey: auth, method: HttpMethod.GET, path: '/brands' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'RobinReach could not be reached.' };
    }
  },
});
