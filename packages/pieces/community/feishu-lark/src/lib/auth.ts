import { PieceAuth, Property } from '@activepieces/pieces-framework';

const markdownDescription = `
**Authentication**:

1. Open the Feishu / Lark group and go to **Settings → Bots → Add Bot → Custom Bot**.
2. Copy the webhook URL and paste it below.
3. If you enabled **Signature Verification** in the bot's security settings, paste the signing secret as well. Leave it empty otherwise.
`;

export const feishuLarkAuth = PieceAuth.CustomAuth({
  displayName: 'Custom Bot Webhook',
  description: markdownDescription,
  required: true,
  props: {
    webhook_url: Property.ShortText({
      displayName: 'Webhook URL',
      description:
        'Custom bot webhook URL, e.g. https://open.feishu.cn/open-apis/bot/v2/hook/... or https://open.larksuite.com/open-apis/bot/v2/hook/...',
      required: true,
    }),
    secret: PieceAuth.SecretText({
      displayName: 'Signing Secret',
      description:
        'Only needed when Signature Verification is enabled in the bot security settings.',
      required: false,
    }),
  },
});
