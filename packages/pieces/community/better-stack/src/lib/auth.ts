import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { betterStackApi } from './common/client';

export const betterStackAuth = PieceAuth.SecretText({
  displayName: 'API Token',
  description: `1. Sign in to Better Stack and open **API tokens** in the settings.
2. Open **Team-based tokens** and select your team.
3. Copy the token labeled **Incidents**, or create a new one with **Incidents** selected.
4. Paste it here.

Use a team-based token. A global API token only works here when it reaches a single team.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await betterStackApi.call({
        token: auth,
        method: HttpMethod.GET,
        path: betterStackApi.PATHS.monitors,
        query: { per_page: '1' },
      });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Better Stack could not be reached.' };
    }
  },
});
