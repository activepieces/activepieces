import { PieceAuth } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { BASE_URL } from './common/props';

export const motionAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `Create an API key in Motion under [Settings > API](https://app.usemotion.com/web/settings/api) and paste it here.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${BASE_URL}/workspaces`,
        headers: {
          'X-API-Key': auth,
        },
      });

      return {
        valid: true,
      };
    } catch {
      return {
        valid: false,
        error: 'Invalid API key.',
      };
    }
  },
});
