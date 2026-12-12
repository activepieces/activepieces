import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { GravitecApiError, gravitecApi } from './common/client';

export const gravitecAuth = PieceAuth.BasicAuth({
  displayName: 'Gravitec Connection',
  description: `Each site in Gravitec has its own App Key and App Secret.

1. Sign in to your Gravitec dashboard.
2. Open the site you want to send pushes for, then open its site settings.
3. Copy the **App Key** and the **App Secret** and paste them here.

A connection reaches the subscribers of that one site. Add another connection for another site.`,
  required: true,
  username: {
    displayName: 'App Key',
    description: 'The App Key from the settings of your site in Gravitec.',
  },
  password: {
    displayName: 'App Secret',
    description: 'The App Secret shown next to the App Key.',
  },
  validate: async ({ auth }) => {
    try {
      await gravitecApi.call({ auth, method: HttpMethod.GET, path: '/messages/1' });
    } catch (error) {
      if (error instanceof GravitecApiError && gravitecApi.isCredentialsRefusal(error)) {
        return { valid: false, error: error.message };
      }
    }
    return { valid: true };
  },
});
