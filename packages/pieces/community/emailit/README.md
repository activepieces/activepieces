# Emailit Piece for Activepieces (`v2.0.0`)

Full Activepieces integration for **Emailit API v2** — covering transactional & marketing emails, inbound email, single & bulk email verification, contacts/tags/lead scoring, audiences & subscribers, suppressions, templates, campaigns, automations, forms, segments, domains, custom events, eCommerce, and instant signed webhook triggers.

## Triggers (11 Instant Signed Webhooks)

All triggers automatically register a webhook via `POST /v2/webhooks` when a flow is enabled (recovering cleanly on `409`), verify `X-Emailit-Signature` / `X-Emailit-Timestamp` HMAC-SHA256 headers with a 300-second replay window, unpack Emailit's batched JSON arrays, and delete the webhook on disable:

- **Email Delivered** (`email.delivered`)
- **Email Bounced** (`email.bounced`)
- **Email Complained** (`email.complained`)
- **Email Opened** (`email.loaded`)
- **Email Clicked** (`email.clicked`)
- **Email Failed or Rejected** (`email.failed`, `email.rejected`)
- **Inbound Email Received** (`email.received`)
- **Form Submitted** (`form.submitted`, optional Form filter)
- **Contact Subscribed** (`subscriber.created`, `subscriber.resubscribed`, optional Audience filter)
- **Contact Unsubscribed** (`subscriber.updated`, `subscriber.deleted`, `email.unsubscribed`, `contact.updated`, optional Audience filter)
- **Watch Emailit Event** (any combination of all 50+ public Emailit events, `all_events`, and custom `c:<name>` / workspace `w:<name>` events)

## Actions (67 Actions across Emailit API v2)

- **Emails**: Send Email (HTML/text/templates/attachments/scheduling/tracking), Get Email, Get Email Body, List Emails, Reschedule Email, Cancel Email, Retry Email, Forward Email
- **Contacts, Tags & Scoring**: Find Contact, List Contacts, Create or Update Contact, Delete Contact, Add Contact Tags, Remove Contact Tags, Update Contact Lead Score
- **Audiences & Subscribers**: List/Create/Update/Delete Audience, List/Add/Update/Remove Subscriber
- **Suppressions**: List/Add/Remove Suppression
- **Templates**: List/Get/Create/Update/Publish/Delete Template
- **Campaigns**: List/Get/Create/Send or Schedule/Cancel Campaign
- **Automations**: List Automations, Trigger Automation, Exit Contact from Automation
- **Forms & Segments**: List Forms, Get Form, List Segments, List Segment Contacts
- **Domains**: List/Get/Create/Verify/Delete Domain
- **Email Verification**: Verify Email Address, Create/Get Bulk Verification List, Get Verification Results
- **Events**: Track Custom Event, Track Custom Events (Batch), List Events
- **eCommerce (Pro+)**: Create or Sync Product, Track Order, Upsert Cart
- **Custom API Call**: Call any Emailit v2 REST endpoint directly

## Configuration

1. Create an API key in [Emailit Workspace Settings](https://app.emailit.com/settings/api-keys) (use a **Full Access** key for webhook triggers and management actions; **Sending Only** keys work with sending actions).
2. Connect your Emailit API key in Activepieces.

## API Documentation

For full details, visit the [Emailit API Documentation](https://emailit.com/docs/api-reference).
