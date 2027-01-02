import { PieceAuth } from '@activepieces/pieces-framework';
import { switchyApi } from './common/client';

export const switchyAuth = PieceAuth.SecretText({
  displayName: 'API Token',
  description: `1. Sign in to Switchy and open the workspace you want to use.
2. Open **Settings** and choose the **Integrations** tab.
3. Click **Generate a token** and copy it.
4. Paste it here.

A token works for one workspace only. To use another workspace, generate a token there and add it as a second connection.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      const data = await switchyApi.graphql({ token: auth, query: WORKSPACES_QUERY });
      if (switchyApi.records(data['workspaces']).length === 0) {
        return {
          valid: false,
          error: 'Switchy found no workspace for this API token. Generate a new token under Settings > Integrations in the workspace you want to use.',
        };
      }
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Switchy could not be reached.' };
    }
  },
});

const WORKSPACES_QUERY = 'query { workspaces { id name } }';
