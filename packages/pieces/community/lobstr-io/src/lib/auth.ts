import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { lobstrIoApi } from './common';

export const lobstrIoAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your lobstr.io API key:

1. Sign in to [lobstr.io](https://app.lobstr.io/dashboard/api?utm_source=activepieces&utm_medium=integration), or create an account. The free plan has 100 credits a month, no card needed.
2. Open **API & MCP** and copy your API key.

Activepieces checks the key by reading your balance, which costs nothing.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await lobstrIoApi.call({ apiKey: auth, method: HttpMethod.GET, path: '/v2/balance' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Invalid API key' };
    }
  },
});
