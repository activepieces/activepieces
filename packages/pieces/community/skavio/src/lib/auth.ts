import { PieceAuth } from '@activepieces/pieces-framework';
import { testAuth } from './common/client';

export const skavioAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Create a key in the Skavio API portal (https://getskavio.com/developers/portal/?utm_source=activepieces&utm_medium=integration) under **API keys**. No account yet? Sign up: https://getskavio.com/login/?mode=register&utm_source=activepieces&utm_medium=integration',
  required: true,
  validate: async ({ auth }) => {
    try {
      await testAuth(auth);
      return { valid: true };
    } catch (e) {
      return { valid: false, error: (e as Error).message };
    }
  },
});
