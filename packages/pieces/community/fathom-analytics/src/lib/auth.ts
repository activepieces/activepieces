import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomClient, FathomApiError } from './common/client';

export const fathomAuth = PieceAuth.SecretText({
  displayName: 'API Token',
  description: `
To create an API token:
1. Go to [https://app.usefathom.com/api](https://app.usefathom.com/api)
2. Click **Create new**
3. Give your token a name and set permissions (Admin, Read Only, or site-specific)
4. Click **Save changes**
5. Copy your API token — you won't be able to retrieve it again after navigating away

Read-only and site-specific tokens work for reports and lookups. Creating or deleting sites needs a token with full (Admin) access.
  `,
  required: true,
  validate: async ({ auth }) => {
    try {
      await fathomClient.request({
        token: auth,
        method: HttpMethod.GET,
        path: ['token'],
        operation: 'check the API token',
      });
      return { valid: true };
    } catch (error) {
      if (error instanceof FathomApiError && (error.status === 401 || error.status === 403)) {
        return {
          valid: false,
          error: 'Invalid API token. Please check your Fathom API credentials.',
        };
      }
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Fathom could not check the API token.',
      };
    }
  },
});
