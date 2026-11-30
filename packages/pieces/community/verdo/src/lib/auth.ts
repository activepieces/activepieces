import { PieceAuth } from '@activepieces/pieces-framework';

export const verdoAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Your Verdo workspace API key. Find it at **Settings → API Keys** in [verdo.ink](https://verdo.ink).',
  required: true,
  validate: async ({ auth }) => {
    if (!auth.startsWith('vrd_')) {
      return {
        valid: false,
        error: 'Verdo API keys start with "vrd_".',
      };
    }
    return { valid: true };
  },
});
