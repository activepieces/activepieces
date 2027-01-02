import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { castmagicApi } from './common/client';

export const castmagicAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `1. Sign in to Castmagic and open the developer dashboard: https://app.castmagic.io/developer
2. Under **Secrets**, generate an API key and copy it right away. Castmagic shows it only once. It starts with \`cast_sk_\`.
3. Paste it here.

The key acts as you, in every space you belong to. API access needs the Starter plan or higher; running prompts, asking questions and instant triggers need the Team plan or higher.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await castmagicApi.call({ apiKey: auth, method: HttpMethod.GET, path: '/spaces' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Castmagic could not be reached.' };
    }
  },
});
