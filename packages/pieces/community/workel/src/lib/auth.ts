import { PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { WORKEL_API_BASE_URL, WorkelMe } from './common/client';

export const workelAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: `
To create a Workel API key:

1. Sign in to [Workel](https://workel.com) as a workspace owner or admin.
2. Go to **Settings → Developers** and click **Create API key**.
3. Give it a name (e.g. "Activepieces") and grant the scopes your flows need:
   - \`read:projects\`, \`read:tasks\`, \`read:members\`, \`read:events\`, \`read:time\` for triggers and lookups
   - \`write:tasks\`, \`write:comments\`, \`write:events\`, \`write:time\`, \`write:attachments\` for actions
4. Copy the key and paste it here.

An API key is bound to one workspace. Add a second connection to reach another workspace.
`,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest<WorkelMe>({
        method: HttpMethod.GET,
        url: `${WORKEL_API_BASE_URL}/me`,
        headers: {
          Authorization: `Bearer ${auth}`,
          Accept: 'application/json',
        },
        timeout: 10000,
      });
      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Invalid Workel API key. Check the key in Settings → Developers and try again.',
      };
    }
  },
});
