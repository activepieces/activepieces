import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { xpostClient } from './common/client';

export const xpostAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `
**How to get your xpost API key:**

1. Sign in at https://xpost.to and open **AI agents** (https://xpost.to/app/agent).
2. Under **Keys**, give the key a name (for example "activepieces") and click **Create key**.
3. Copy the key — it is shown only once — and paste it below.

The key reaches one xpost project: the social accounts connected in it, and nothing else.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await xpostClient.request({ token: auth, method: HttpMethod.GET, path: '/project' });
      return { valid: true };
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'xpost could not check the API key.',
      };
    }
  },
  getConnectionIdentifier: async ({ auth }) => {
    try {
      const project = await xpostClient.request<{ name?: string | null }>({
        token: auth,
        method: HttpMethod.GET,
        path: '/project',
      });
      return project.name ?? undefined;
    } catch {
      return undefined;
    }
  },
});
