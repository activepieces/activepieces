import { PieceAuth, Property } from '@activepieces/pieces-framework';

export const mattermostAuth = PieceAuth.CustomAuth({
  description: `
**Workspace URL**: the address you open Mattermost at, for example \`https://your-workspace.cloud.mattermost.com\`.

**Bot Token**:
1. In Mattermost, open the product menu (top left) > **Integrations > Bot Accounts** and click **Add Bot Account**.
2. Create the bot and copy its access token. It is shown only once.
3. Add the bot to the teams and channels it should post in.

If Bot Accounts is missing, a System Admin turns it on in **System Console > Integrations > Bot Accounts**.
`,
  required: true,
  props: {
    workspace_url: Property.ShortText({
      displayName: 'Workspace URL',
      description:
        'The address you open Mattermost at, without a team or channel path.',
      placeholder: 'https://your-workspace.cloud.mattermost.com',
      required: true,
    }),
    token: PieceAuth.SecretText({
      displayName: 'Bot Token',
      description: 'Shown only once, right after you create the bot.',
      required: true,
    }),
  },
});
