import { PieceAuth } from '@activepieces/pieces-framework';
import { EnrichlayerApiError, enrichlayerApiCall } from './common/client';
import { ENDPOINTS } from './common/constants';

export const enrichlayerAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    `You can obtain your API key from [Dashboard Settings](https://enrichlayer.com/dashboard/api-key/).`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await enrichlayerApiCall({
        apiKey: auth,
        path: ENDPOINTS.CREDIT_BALANCE,
        queryParams: {},
      });
      return { valid: true };
    } catch (e) {
      if (e instanceof EnrichlayerApiError && e.httpStatus === 401) {
        return { valid: false, error: 'Invalid API key. Copy it again from the Enrich Layer dashboard.' };
      }
      if (e instanceof EnrichlayerApiError && e.httpStatus === 403) {
        return { valid: false, error: 'The API key was rejected (403). The account may be out of credits or the key may be disabled.' };
      }
      return {
        valid: false,
        error: e instanceof Error ? e.message : 'Could not validate the API key.',
      };
    }
  },
});
