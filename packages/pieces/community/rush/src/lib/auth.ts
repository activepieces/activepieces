import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { rushApiCall } from './common';

export const rushAuth = PieceAuth.CustomAuth({
  displayName: 'Connection',
  description: `To connect Rush:

1. Sign in at [cloud.getrush.ai](https://cloud.getrush.ai).
2. Open **Developers** and create an API key. Copy it; it starts with \`rk_live_\`.
3. Enter your organization's slug, the one the console shows for your organization.

Runs started with an API key are paid from your organization's prepaid Rush credits.`,
  required: true,
  props: {
    api_key: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'The key from the Developers page, starting with rk_live_.',
      required: true,
    }),
    org: Property.ShortText({
      displayName: 'Organization',
      description: 'Your organization slug or id.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await rushApiCall({ auth, method: HttpMethod.GET, path: '/agents' });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error:
          'Rush did not accept this API key for this organization. Check the key on the Developers page and the organization slug.',
      };
    }
  },
});
