# Bird

Send email, SMS and WhatsApp messages, check their delivery, and send and check verification codes with [Bird](https://bird.com).

This piece uses Bird's current platform on bird.com. For workspaces on the older app.bird.com platform, use the MessageBird piece.

## Connection

In the Bird dashboard, go to **Platform tools > API keys** and create a key with `workspace` (read) plus the scopes your actions need. Paste it into the connection. Keys start with `bk_eu1_` or `bk_us1_`, and the region is picked from the key.

## Actions

- **Email:** Send Email, Send Email from Template, Get Email, List Sent Emails, List Received Emails
- **SMS:** Send SMS, Send SMS from Template, Get SMS, List SMS Messages
- **WhatsApp:** Send WhatsApp Message, Send WhatsApp Template Message, Get WhatsApp Message, List WhatsApp Messages
- **Verify:** Send Verification Code, Check Verification Code, Resend Code on Next Channel
- **Custom API Call** for anything else in the Bird API

Send actions confirm that Bird accepted the message. Use the matching Get action with the returned ID to read its delivery status. List actions return one page; map **Next cursor** into **Next Page Cursor** to read the next one.

Free-form WhatsApp messages need your own WhatsApp number connected to Bird and only reach contacts who messaged you in the last 24 hours. Templates work at any time.
