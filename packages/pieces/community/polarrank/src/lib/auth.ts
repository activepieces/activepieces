import { PieceAuth } from '@activepieces/pieces-framework';
import { polarRankApi } from './common/client';

export const polarRankAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:

1. Log in to Polar Rank at https://polarrank.ai/app.
2. Open **Settings** (https://polarrank.ai/app/settings).
3. Create an API key and copy it. It starts with \`rp_live_\`.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await polarRankApi.whoami({ apiKey: auth });
      return { valid: true };
    } catch {
      return { valid: false, error: 'Invalid API key.' };
    }
  },
  getConnectionIdentifier: async ({ auth }) => {
    try {
      const account = await polarRankApi.whoami({ apiKey: auth });
      return account.workspace?.name;
    } catch {
      return undefined;
    }
  },
});
