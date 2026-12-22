import { PieceAuth } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { EVERYINFRA_API_BASE_URL } from './common/client';

const markdownDescription = `
Follow these steps to get your EveryInfra API key:

1. Create an account or sign in at [EveryInfra Console](https://everyinfra.com/app?ref=d1-ap-piece-b1).
2. Generate an API key and paste it below. Validation hits the free read-only \`GET /api/v1/account\` endpoint.
`;

export const everyinfraAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: markdownDescription,
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${EVERYINFRA_API_BASE_URL}/api/v1/account`,
        headers: {
          Authorization: `Bearer ${auth}`,
        },
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid EveryInfra API key. Create or check your key at https://everyinfra.com/app?ref=d1-ap-piece-b1',
      };
    }
  },
});
