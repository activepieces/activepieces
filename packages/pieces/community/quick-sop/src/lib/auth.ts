import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';

export const quickSopAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:
1. Sign in to the Quick SOP web dashboard at https://app.quicksophq.com
2. Go to **Settings > API and webhooks**.
3. Click **Make a key**. Choose **Read and write** if you want to add people, assign SOPs or raise actions.
4. Copy the key (it starts with \`qsk_\`) and paste it here.

You need a Quick SOP Business workspace. New workspaces get a free 14-day trial.`,
  required: true,
  validate: async ({ auth }) => {
    const me = await fetchMe({ apiKey: auth });
    if (me === null) {
      return {
        valid: false,
        error: 'Quick SOP did not accept this key. Check it was copied in full and has not been revoked.',
      };
    }
    return { valid: true };
  },
  getConnectionIdentifier: async ({ auth }) => {
    const me = await fetchMe({ apiKey: auth });
    return me?.workspace.name;
  },
});

async function fetchMe({ apiKey }: { apiKey: string }): Promise<Me | null> {
  try {
    const res = await httpClient.sendRequest<Me>({
      method: HttpMethod.GET,
      url: 'https://app.quicksophq.com/v1/me',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    return res.body;
  } catch {
    return null;
  }
}

type Me = { workspace: { id: string; name: string } };
