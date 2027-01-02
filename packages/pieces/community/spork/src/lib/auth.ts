import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sporkRequest } from './common/client';

const markdownDescription = `
Follow these steps to create a scoped Spork API key:

1. Sign in or create a free account at [spork.run](https://spork.run/app/keys) (1,000 free trial credits, no card required).
2. Mint a scoped API key (optionally restricting tools and daily credit caps).
3. Paste your \`spork_live_...\` key below.
`;

export const sporkAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: markdownDescription,
  required: true,
  validate: async ({ auth }) => {
    try {
      await sporkRequest(auth, HttpMethod.GET, '/v1/balance');
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid Spork API key. Verify your spork_live_... key at https://spork.run/app/keys.',
      };
    }
  },
});
