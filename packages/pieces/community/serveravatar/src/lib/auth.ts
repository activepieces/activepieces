import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { serveravatarApi } from './common/client';

export const serveravatarAuth = PieceAuth.SecretText({
  displayName: 'API Token',
  description: `1. Sign in to ServerAvatar and open your **Account** page.
2. Find the API token there and copy it.
3. Paste it here.

Only one API token is active at a time. If you create a new one, the old one stops working, and so does every connection that uses it.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await serveravatarApi.call({ token: auth, method: HttpMethod.GET, path: '/organizations' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'ServerAvatar could not be reached.' };
    }
  },
});
