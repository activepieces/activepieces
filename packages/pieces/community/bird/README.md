# Bird

Send email, SMS and WhatsApp messages, check their delivery, and send and check verification codes with [Bird](https://bird.com).

This piece uses Bird's current platform on bird.com. For workspaces on the older app.bird.com platform, use the MessageBird piece.

## Connection

Connect with either:

- **Bird Account (OAuth2):** sign in to Bird and choose the workspace.
- **API Key:** in the Bird dashboard, go to **Platform tools > API keys** and create a key with `workspace` (read) plus the scopes your actions need. Keys start with `bk_eu1_` or `bk_us1_`.

The region is picked from the token or key.

## Actions

- **Email:** Send Email, Send Email from Template, Get Email, List Sent Emails, List Received Emails
- **SMS:** Send SMS, Send SMS from Template, Get SMS, List SMS Messages
- **WhatsApp:** Send WhatsApp Message, Send WhatsApp Template Message, Get WhatsApp Message, List WhatsApp Messages
- **Verify:** Send Verification Code, Check Verification Code, Resend Code on Next Channel
- **Custom API Call** for anything else in the Bird API
