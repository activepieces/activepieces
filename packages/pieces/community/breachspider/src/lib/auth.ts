import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import {
  BreachSpiderApiError,
  apiKeyOf,
  breachspiderRequest,
} from './common/client';

export const breachspiderAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description:
    'Your BreachSpider API key (starts with `bs_live_`). Get one, including a free 14-day trial key, on the [developer page](https://breachspider.com/developers).',
  validate: async ({ auth }) => {
    const apiKey = apiKeyOf(auth);
    if (apiKey === '') {
      return { valid: false, error: 'Enter your BreachSpider API key.' };
    }
    try {
      await breachspiderRequest({
        apiKey,
        method: HttpMethod.GET,
        path: '/v1/health',
        operation: 'key check',
      });
      return { valid: true };
    } catch (error) {
      if (
        error instanceof BreachSpiderApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        return {
          valid: false,
          error:
            'The API key was refused. Copy the full key from the BreachSpider developer page.',
        };
      }
      return {
        valid: false,
        error: `Could not reach BreachSpider to check the key: ${
          error instanceof Error ? error.message : String(error)
        }`,
      };
    }
  },
});
