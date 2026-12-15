import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { billionverifyApi, BillionVerifyApiError } from './common/client';

export const billionverifyAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:
1. Sign in to [BillionVerify](https://billionverify.com).
2. Open **API Keys** in the dashboard and create a key.
3. Copy the key and paste it here.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await billionverifyApi.send({
        apiKey: auth,
        method: HttpMethod.GET,
        path: '/v1/credits',
      });
      return { valid: true };
    } catch (e) {
      if (e instanceof BillionVerifyApiError && (e.status === 401 || e.status === 403)) {
        return { valid: false, error: 'Invalid API key.' };
      }
      return {
        valid: false,
        error: 'Could not reach BillionVerify to check the API key. Try again.',
      };
    }
  },
});
