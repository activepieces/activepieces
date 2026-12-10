import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { TINYFISH_SEARCH_URL, tinyfishClient } from './common/client';

export const tinyfishAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: `
**Get your TinyFish API key:**

1. Sign in at https://agent.tinyfish.ai
2. Navigate to **API Keys**
3. Create a new key (it starts with \`sk-tinyfish-\`) and paste it here.
  `,
  validate: async ({ auth }) => {
    try {
      // Search is free within the daily allowance, so this check costs nothing.
      await tinyfishClient.request({
        apiKey: auth,
        baseUrl: TINYFISH_SEARCH_URL,
        method: HttpMethod.GET,
        path: '/',
        queryParams: { query: 'tinyfish' },
      });
      return { valid: true };
    } catch (e) {
      return { valid: false, error: 'Invalid API key' };
    }
  },
});
