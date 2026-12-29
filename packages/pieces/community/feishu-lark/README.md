# pieces-feishu-lark

Send messages to a Feishu / Lark group through a custom bot webhook.

## Authentication

1. Open the Feishu / Lark group, go to **Settings → Bots → Add Bot → Custom Bot**.
2. Copy the webhook URL (it looks like `https://open.feishu.cn/open-apis/bot/v2/hook/...` or `https://open.larksuite.com/open-apis/bot/v2/hook/...`) and paste it into the connection.
3. If you enabled **Signature Verification** in the bot's security settings, also paste the signing secret. Leave it empty otherwise.

## Actions

- **Send Message** — sends a text message or an interactive card (`msg_type: "interactive"`) to the group. When a signing secret is configured, each request is signed with HMAC-SHA256 (`timestamp` + `sign` fields) as required by Feishu / Lark.

## Building

Run `turbo run build --filter=@activepieces/piece-feishu-lark` to build the library.
