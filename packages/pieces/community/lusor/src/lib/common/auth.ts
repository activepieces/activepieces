import { PieceAuth } from '@activepieces/pieces-framework';
import { LusorClient, redactSecret } from './client';

export const lusorAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Create a Lusor workspace API key in the Lusor dashboard under Settings > API Keys. Sent in the X-Api-Key header.',
  required: true,
  validate: async ({ auth }) => {
    try {
      const client = new LusorClient({ apiKey: auth });
      await client.verifyCredentials();
      return { valid: true };
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      return {
        valid: false,
        error: redactSecret(rawMessage, auth),
      };
    }
  },
});
