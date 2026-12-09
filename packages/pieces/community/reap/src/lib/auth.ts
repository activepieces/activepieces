import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { reapApi } from './common/client';

export const reapAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `1. Sign in to Reap at app.reap.video.
2. Click **API Keys** in the left sidebar, or open your avatar menu and go to **Settings** > **API Keys**.
3. Click **Create a Secret Key**, give it a name and click **Create Key**.
4. Copy the key (Reap shows it only once) and paste it here.

The Reap API needs a paid plan. A workspace on the free plan has no API access.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await reapApi.call({ apiKey: auth, method: HttpMethod.GET, path: '/get-plan-usage' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Reap could not be reached.' };
    }
  },
});
