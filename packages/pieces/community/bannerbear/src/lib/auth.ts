import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { bannerbearClient } from './common/client';

export const bannerbearAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `Your Bannerbear API key. Both key types work.

**V5 key** (starts with \`bb_ak_v5_\`)
1. Open [API Keys](https://app.bannerbear.com/v5/api_keys) in Bannerbear.
2. Create a key and copy it.
3. Paste it below.

**V2 project key** (older accounts)
1. Open your project in Bannerbear.
2. Go to **Settings → Project API Key**.
3. Copy the key and paste it below.

Master keys are not supported.`,
  required: true,
  validate: async ({ auth }) => {
    const apiKey = auth.trim();
    const path =
      bannerbearClient.getVersion(apiKey) === 'v5' ? '/account' : '/auth';
    try {
      await bannerbearClient.request({ apiKey, method: HttpMethod.GET, path });
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Invalid API key.',
      };
    }
  },
});
