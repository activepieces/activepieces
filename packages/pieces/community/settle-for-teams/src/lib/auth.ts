import { PieceAuth } from '@activepieces/pieces-framework';

export const settleTeamsAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description:
    'Your Settle for Teams API key. Find it at **Settings → API Keys** in [settle.ink](https://settle.ink).',
  required: true,
  validate: async ({ auth }) => {
    if (!auth.startsWith('stlk_')) {
      return {
        valid: false,
        error: 'Settle for Teams API keys start with "stlk_".',
      };
    }
    return { valid: true };
  },
});
