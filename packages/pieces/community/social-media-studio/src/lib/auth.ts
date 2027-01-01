import { PieceAuth } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { socialMediaStudioClient } from './common/client';

export const socialMediaStudioAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:
1. Sign in to [Social media studio](https://app.so-me.studio).
2. Go to **Settings > API Keys** and select **Create API key**.
3. Copy the key. It starts with \`sk_live_\`.

API access needs a paid Social media studio plan.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${socialMediaStudioClient.baseUrl}/v1/settings/organization`,
        headers: { 'X-API-Key': auth },
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error:
          'Social media studio did not accept this API key. Check that it is copied in full and that your plan includes API access.',
      };
    }
  },
});
