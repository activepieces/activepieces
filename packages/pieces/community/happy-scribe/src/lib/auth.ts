import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { happyScribeApi } from './common/client';

export const happyScribeAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `1. Sign in to HappyScribe at https://www.happyscribe.com
2. Open your **Account** page (click your name or picture, then Account).
3. Copy the **API key** shown there and paste it here.

The key acts as you, in every organization (workspace) you belong to.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await happyScribeApi.call({ apiKey: auth, method: HttpMethod.GET, path: '/organizations' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'HappyScribe could not be reached.' };
    }
  },
});
