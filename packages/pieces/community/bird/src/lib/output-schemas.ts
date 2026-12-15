import type { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

function listSchema({ items, description }: { items: OutputSchemaField[]; description: string }): OutputSchema {
  return { fields: [{ key: 'data', label: 'Data', description, listItems: items }, ...cursorFields] };
}

const emailMessageFields: OutputSchemaField[] = [
  {
    key: 'accepted_count',
    label: 'Accepted count',
    format: 'number',
    description: 'How many recipients are in the `accepted` state, meaning we have the message and are getting ready to deliver it.',
  },
  {
    key: 'attachments',
    label: 'Attachments',
    description: 'Attachment metadata for the send. Empty when no attachments were included. Raw content is not echoed. When content storage is enabled, download an attachment by its `id` via the message\'s attachment endpoint.',
    listItems: [
      {
        key: 'content_id',
        label: 'Content ID',
        description: 'The Content-ID set at send time, when the attachment was inline.',
      },
      {
        key: 'content_type',
        label: 'Content type',
        description: 'Resolved MIME type at send time.',
      },
      {
        key: 'filename',
        label: 'Filename',
        description: 'Filename as shown to the recipient.',
      },
      {
        key: 'id',
        label: 'ID',
        description: 'Attachment ID, stable per email send.',
      },
      {
        key: 'inline',
        label: 'Inline',
        format: 'boolean',
        description: 'True when the attachment was sent inline via a `content_id` reference in the HTML body, false for regular file attachments.',
      },
      {
        key: 'size',
        label: 'Size',
        format: 'number',
        description: 'Decoded size in bytes.',
      },
    ],
  },
  {
    key: 'bcc',
    label: 'BCC',
    description: 'BCC recipients.',
    listItems: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
  {
    key: 'bounced_count',
    label: 'Bounced count',
    format: 'number',
    description: 'Number of recipients that resulted in a permanent delivery failure.',
  },
  {
    key: 'brand_id',
    label: 'Brand ID',
    description: 'The brand this email was sent under.',
  },
  {
    key: 'broadcast_id',
    label: 'Broadcast ID',
    description: 'The broadcast that sent this message. Absent for a send that was not part of a broadcast. A broadcast records one message per recipient, and every one of them carries the same value here.',
  },
  {
    key: 'category',
    label: 'Category',
    description: 'Content classification, which controls suppression policy:  - `marketing`: Blocks on all suppression reasons. - `transactional`: Allows delivery through complaint and unsubscribe suppressions, for receipts, password resets, and similar operational mail.',
  },
  {
    key: 'cc',
    label: 'CC',
    description: 'CC recipients.',
    listItems: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
  {
    key: 'click_count',
    label: 'Click count',
    format: 'number',
    description: 'Total click events across all recipients.',
  },
  {
    key: 'complained_count',
    label: 'Complained count',
    format: 'number',
    description: 'Number of recipients that reported spam.',
  },
  {
    key: 'created_at',
    label: 'Created at',
    format: 'datetime',
    description: 'When the send request was accepted.',
  },
  {
    key: 'deferred_count',
    label: 'Deferred count',
    format: 'number',
    description: 'Number of recipients in transient delivery deferral. Their mail server asked for a retry, and delivery attempts continue.',
  },
  {
    key: 'delivered_at',
    label: 'Delivered at',
    description: 'When all recipients reached a terminal delivered state, or null if not yet fully delivered.',
  },
  {
    key: 'delivered_count',
    label: 'Delivered count',
    format: 'number',
    description: 'How many recipients\' messages were accepted by their mail server.',
  },
  {
    key: 'delivery_latency_ms',
    label: 'Delivery latency ms',
    description: 'Time between the message being processed and the receiving mail server accepting it, in milliseconds, for the fastest delivered recipient. Null until the first recipient is delivered.',
  },
  {
    key: 'from',
    label: 'From',
    description: 'Sender address. `name` is present when a display name was provided on the send.',
    children: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
  {
    key: 'id',
    label: 'ID',
    description: 'Message ID.',
  },
  {
    key: 'in_reply_to_message_id',
    label: 'In reply to message ID',
    description: 'The message this one is a reply to, if any.',
  },
  {
    key: 'metadata',
    label: 'Metadata',
    description: 'Any JSON you kept on the message. We store it and hand it back in webhook payloads, and that is all it does. If you want to search or filter by it, use `tags` instead.',
  },
  {
    key: 'open_count',
    label: 'Open count',
    format: 'number',
    description: 'Total open events across all recipients.',
  },
  {
    key: 'parameters',
    label: 'Parameters',
    description: 'The substitution values this send supplied, whether inline or from a template, or null if none were supplied. They are the values applied to `subject` and to the bodies the content endpoint returns, kept so you can see what produced the delivered copy and not only the result.',
  },
  {
    key: 'processed_count',
    label: 'Processed count',
    format: 'number',
    description: 'How many recipients the message has been prepared for and queued for delivery.',
  },
  {
    key: 'processing_latency_ms',
    label: 'Processing latency ms',
    description: 'Time between the send being accepted and the message being prepared for delivery, in milliseconds, for the fastest recipient. Null until the first recipient reaches `processed`.',
  },
  {
    key: 'rejected_count',
    label: 'Rejected count',
    format: 'number',
    description: 'Number of recipients rejected before delivery. Read the per-recipient `rejection_reason` field on `GET /v1/email/messages/{message_id}/recipients` for the specific cause.',
  },
  {
    key: 'reply_to',
    label: 'Reply to',
    description: 'Reply-To addresses, if set on the send. Empty/null when no Reply-To was provided.',
  },
  {
    key: 'requested_language',
    label: 'Requested language',
    description: 'The template language this send asked for, in canonical form (`pt-BR` for a request of `pt-br`). Null when the send named no language (it took the template\'s default) or used no template at all. Compare it with `resolved_language`: when they differ, the language you asked for was not available and the template\'s `on_missing_language` policy chose the one shown there instead.',
  },
  {
    key: 'resolved_language',
    label: 'Resolved language',
    description: 'The template language this send was actually delivered in, in canonical form. Null when the send used no template. A non-null value with a null `requested_language` means the send named no language and took the template\'s default.',
  },
  {
    key: 'scheduled_at',
    label: 'Scheduled at',
    format: 'datetime',
    description: 'When this message is scheduled to send, for a send created with a future send time. Absent for an immediate send. Stays set after the scheduled send fires.',
  },
  {
    key: 'status',
    label: 'Status',
  },
  {
    key: 'subject',
    label: 'Subject',
    description: 'The subject line as delivered. For a send that used a template, the stored subject is the template\'s, so this reports it with the send\'s `parameters` substituted in, which is what the recipient saw.',
  },
  {
    key: 'subject_recipient_id',
    label: 'Recipient ID',
    description: 'The ID of this email\'s recipient record.',
  },
  {
    key: 'tags',
    label: 'Tags',
    description: 'Labels on this message, each one a `name` and a `value`, that you can filter and search messages by. Use tags for anything you want to find messages by later, and `metadata` for data you only want handed back to you.',
    listItems: [
      {
        key: 'name',
        label: 'Name',
        description: 'Tag name. ASCII letters, digits, underscore, and hyphen only. Case-sensitive. Maximum 32 characters.',
      },
      {
        key: 'value',
        label: 'Value',
        description: 'Tag value. ASCII letters, digits, underscore, and hyphen only. Case-sensitive. Maximum 64 characters.',
      },
    ],
  },
  {
    key: 'template_id',
    label: 'Template ID',
    description: 'The template this send rendered from, or null for a send that supplied its content inline.',
  },
  {
    key: 'template_version_id',
    label: 'Template version ID',
    description: 'The exact template version this send rendered from, or null for an inline send. A template\'s live version changes every time you submit it, so this is what identifies the wording that was actually delivered, together with `resolved_language`.',
  },
  {
    key: 'thread_id',
    label: 'Thread ID',
    description: 'Thread this message belongs to, or null when the message is not part of one.',
  },
  {
    key: 'to',
    label: 'To',
    description: 'Primary recipients. Length is the recipient count. Use the broadcasts endpoint for audience-targeted sends. Each entry\'s `name` is present when a display name was provided on the send.',
    listItems: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
  {
    key: 'total_latency_ms',
    label: 'Total latency ms',
    description: 'End-to-end accept → delivered time for the fastest delivered recipient, in milliseconds. Null until the first recipient is delivered.',
  },
  {
    key: 'track_clicks',
    label: 'Track clicks',
    format: 'boolean',
    description: 'Whether click tracking is enabled for this send.',
  },
  {
    key: 'track_opens',
    label: 'Track opens',
    format: 'boolean',
    description: 'Whether open tracking is enabled for this send.',
  },
];

const inboundEmailFields: OutputSchemaField[] = [
  {
    key: 'attachments',
    label: 'Attachments',
    description: 'Metadata for each attachment found on the message. Empty when the message had no attachments.',
    listItems: [
      {
        key: 'content_type',
        label: 'Content type',
        description: 'MIME type parsed from the attachment part, or `null` when absent.',
      },
      {
        key: 'filename',
        label: 'Filename',
        description: 'Filename from the attachment\'s Content-Disposition, or `null` when the sender did not name the part.',
      },
      {
        key: 'id',
        label: 'ID',
        description: 'Attachment ID, stable within the received message.',
      },
      {
        key: 'size',
        label: 'Size',
        format: 'number',
        description: 'Size of the attachment in bytes.',
      },
    ],
  },
  {
    key: 'authentication',
    label: 'Authentication',
    description: 'DMARC result for the domain in the received message\'s `From` header.  - `pass`: SPF or DKIM passed and aligned with that domain. - `fail`: DMARC was evaluated and did not pass. - `unknown`: no trustworthy verdict is available.  This follows `dmarc_pass` and does not verify a particular person. The receiving provider currently supplies no DMARC result, so received messages report `unknown`.',
  },
  {
    key: 'cc',
    label: 'CC',
    description: 'Recipients on the message\'s Cc header.',
    listItems: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
  {
    key: 'dkim_pass',
    label: 'Dkim pass',
    description: 'Whether the receiving provider verified a DKIM signature. A passing signature makes this `true` even when another signature fails. Missing signatures and inconclusive verification results are `null`.',
  },
  {
    key: 'dmarc_pass',
    label: 'Dmarc pass',
    description: 'Whether SPF or DKIM passed and aligned with the domain in the message\'s `From` header. The receiving provider currently supplies no DMARC result, so this is `null`.',
  },
  {
    key: 'from',
    label: 'From',
    description: 'Sender address parsed from the message.',
    children: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
  {
    key: 'id',
    label: 'ID',
    description: 'Received message ID.',
  },
  {
    key: 'in_reply_to',
    label: 'In reply to',
    description: 'The `In-Reply-To` header, which holds the Message-ID this message is replying to. `null` when the message is not a reply.',
  },
  {
    key: 'message_id',
    label: 'Message ID',
    description: 'RFC 5322 Message-ID header from the sender, or `null` when the sender did not include one.',
  },
  {
    key: 'received_at',
    label: 'Received at',
    format: 'datetime',
    description: 'When the message was received.',
  },
  {
    key: 'references',
    label: 'References',
    description: 'The References header, which holds every Message-ID in this conversation, oldest first. Left out when the message arrived without one.',
  },
  {
    key: 'spam_score',
    label: 'Spam score',
    description: 'Content spam score when available. The receiving provider currently supplies no score, so this is `null`.',
  },
  {
    key: 'spf_pass',
    label: 'Spf pass',
    description: 'Whether the receiving provider reports that SPF authorized the envelope sender for the sending server. A soft failure is `false`. Missing, neutral and inconclusive results are `null`.',
  },
  {
    key: 'subject',
    label: 'Subject',
    description: 'Subject line as received, or `null` when the message had no subject.',
  },
  {
    key: 'thread_id',
    label: 'Thread ID',
    description: 'Conversation this message belongs to, or `null` when it is not grouped into one.',
  },
  {
    key: 'to',
    label: 'To',
    description: 'Recipients on the message\'s To header.',
    listItems: [
      {
        key: 'email',
        label: 'Email',
        description: 'Email address.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Display name shown alongside the address in mail clients.',
      },
    ],
  },
];

const smsMessageFields: OutputSchemaField[] = [
  {
    key: 'carrier',
    label: 'Carrier',
    description: 'Carrier that handled the message. Absent until a delivery receipt identifies it, and on a received message the carrier reports it only where a carrier fee applies.',
  },
  {
    key: 'category',
    label: 'Category',
    description: 'Content classification supplied for free text or derived from the template. Null for inbound messages.',
  },
  {
    key: 'content_type',
    label: 'Content type',
    description: 'The kind of message, for example sms.',
  },
  {
    key: 'cost',
    label: 'Cost',
    description: 'What the message cost, split into Bird\'s charge and any third-party fees passed through. Null until the message has been priced.',
    children: [
      { key: 'amount', label: 'Amount', description: 'Total cost of the message.' },
      { key: 'currency_code', label: 'Currency', description: 'Currency of the amounts, for example USD.' },
      { key: 'transaction_amount', label: 'Bird charge', description: 'The part of the cost charged by Bird.' },
      { key: 'passthrough_amount', label: 'Passthrough amount', description: 'Third-party fees passed through, or null when there are none.' },
    ],
  },
  {
    key: 'country_code',
    label: 'Country code',
    description: 'Two-letter country code of the recipient, for example IN.',
  },
  {
    key: 'created_at',
    label: 'Created at',
    format: 'datetime',
    description: 'When the message was accepted (outbound) or received (inbound).',
  },
  {
    key: 'delivered_at',
    label: 'Delivered at',
    description: 'When delivery was confirmed. Null until then.',
  },
  {
    key: 'direction',
    label: 'Direction',
    description: 'Whether the message was sent from a Bird sender (`outbound`) or received from a subscriber (`inbound`).',
  },
  {
    key: 'from',
    label: 'From',
    description: 'Where the message came from. On an outbound message this is the sender you sent it from: an E.164 number, an alphanumeric sender ID, or a short code. On an inbound message, this is the phone number that sent it to you.',
  },
  {
    key: 'id',
    label: 'ID',
    description: 'ID of the message, assigned when the send is accepted. Pass it as `message_id` to the get-message endpoint.',
  },
  {
    key: 'last_error',
    label: 'Last error',
    description: 'Failure detail on a message that failed, was rejected, was not delivered, or expired. Absent otherwise.',
  },
  {
    key: 'mcc_mnc',
    label: 'Mcc mnc',
    description: 'Mobile country code and mobile network code of the carrier. Absent until the carrier is identified.',
  },
  {
    key: 'metadata',
    label: 'Metadata',
    description: 'Arbitrary JSON metadata stored on the message and echoed in webhook payloads.',
  },
  {
    key: 'options',
    label: 'Options',
    description: 'The settings applied to this message, with any option you omitted filled in with the default in force when you sent it. Absent on inbound messages, and on any outbound message for which no settings were recorded.',
    children: [
      {
        key: 'smart_encoding',
        label: 'Smart encoding',
        format: 'boolean',
        description: 'Whether Bird replaced characters outside the GSM-7 alphabet in this message\'s body with their closest equivalent before sending it. When `true`, `text` is the body as sent and `segments` describes that body.',
      },
    ],
  },
  {
    key: 'requested_language',
    label: 'Requested language',
    description: 'The template language requested by the send, in canonical form. Null when the send named no language or used no template.',
  },
  {
    key: 'resolved_language',
    label: 'Resolved language',
    description: 'The template language whose text was rendered, in canonical form. Null when the send used no template. This can differ from `requested_language` when the template\'s fallback policy selects another language.',
  },
  {
    key: 'segments',
    label: 'Segments',
    description: 'Segment breakdown for the body.',
    children: [
      {
        key: 'characters',
        label: 'Characters',
        format: 'number',
        description: 'Character count of the body, counted in Unicode code points under either encoding. This is not the segment measure: a `GSM_7BIT` extended-table character counts once here but costs two septets, and a `UCS2` emoji outside the Basic Multilingual Plane counts once here but costs two of the segment\'s 70 code units.',
      },
      {
        key: 'count',
        label: 'Count',
        format: 'number',
        description: 'Number of segments the body is split into. Each segment is a billable unit.',
      },
      {
        key: 'encoding',
        label: 'Encoding',
        description: 'Encoding used for the body. The `GSM_7BIT` encoding fits 160 septets (seven-bit units) in one segment, or 153 per part in a multi-segment message. The `UCS2` encoding applies when the body contains a character outside the GSM 03.38 alphabet, including emoji, CJK, and some accented characters. It fits 70 UTF-16 code units in one segment, or 67 per part.  Neither limit counts characters, and both alphabets have characters that cost two units. Under `GSM_7BIT` there are ten such entries, and they are the whole set: `^`, `{`, `}`, `\\`, `[`, `]`, `~`, `|`, `€`, and the form feed control. Eighty of those fill a single segment. Under `UCS2` an emoji outside the Basic Multilingual Plane is a surrogate pair costing two code units, so 35 of those fill a single segment.',
      },
    ],
  },
  {
    key: 'sent_at',
    label: 'Sent at',
    description: 'When the message was handed to the carrier. Null until then.',
  },
  {
    key: 'status',
    label: 'Status',
  },
  {
    key: 'tags',
    label: 'Tags',
    description: 'Structured `{name, value}` filter labels applied to this message.',
    listItems: [
      {
        key: 'name',
        label: 'Name',
        description: 'Tag name. ASCII letters, digits, underscore, and hyphen only. Case-sensitive. Maximum 32 characters.',
      },
      {
        key: 'value',
        label: 'Value',
        description: 'Tag value. ASCII letters, digits, underscore, and hyphen only. Case-sensitive. Maximum 64 characters.',
      },
    ],
  },
  {
    key: 'template_content_hash',
    label: 'Template content hash',
    description: 'The rendered language\'s source fingerprint, or null for a free-text message.',
  },
  {
    key: 'template_id',
    label: 'Template ID',
    description: 'The template rendered for this message, or null for a free-text message.',
  },
  {
    key: 'template_version_id',
    label: 'Template version ID',
    description: 'The workspace published version or synthetic built-in version rendered at acceptance, or null for a free-text message. For a built-in template, `template_content_hash` identifies the exact catalogue source.',
  },
  {
    key: 'text',
    label: 'Text',
    description: 'The message body. Every message carries body text, attachments, or both, so this is absent only on a received message that carried attachments and no text. For a template send, this is the rendered text after parameter substitution. When `category` is `authentication` (a message carrying a one-time code), this is `**REDACTED**`: the code still reaches the recipient, but the API does not retain it for later reads.',
  },
  {
    key: 'to',
    label: 'To',
    description: 'Where the message went. On an outbound message this is the recipient\'s phone number in E.164 format; on an inbound one it is your own number that received it.',
  },
  {
    key: 'validity_period',
    label: 'Validity period',
    format: 'number',
    description: 'Preview feature: how long, in seconds, the carrier may keep attempting delivery before the message is marked `expired`. Not returned yet.',
  },
];

const whatsappMessageFields: OutputSchemaField[] = [
  {
    key: 'audio',
    label: 'Audio',
    description: 'Audio the message carried.',
    children: [
      {
        key: 'id',
        label: 'ID',
        description: 'ID of the stored file, to pass as `media_id` when fetching it. Absent on an outbound message, whose file we never stored.',
      },
      {
        key: 'mime_type',
        label: 'Mime type',
        description: 'Media type WhatsApp reported for the file, for example `image/jpeg`. Absent on outbound messages.',
      },
      {
        key: 'url',
        label: 'URL',
        description: 'Where to fetch the media. On an inbound message this is a Bird URL you fetch with your API key; it is absent when the file could not be retrieved from WhatsApp. It stays populated after the stored bytes expire, and the link returns `410` from then on. On an outbound message it is the URL the sender supplied, whose availability is the sender\'s to guarantee.',
      },
      {
        key: 'voice',
        label: 'Voice',
        format: 'boolean',
        description: 'Whether this is a voice note rather than an attached audio file. A voice note auto-downloads in the WhatsApp client and can be transcribed for the recipient.',
      },
    ],
  },
  {
    key: 'contact_cards',
    label: 'Contact cards',
    description: 'Contact cards on this message: cards the contact shared, either by tapping a button that asked for their number or by sending one from their address book, or the cards this workspace sent.',
    listItems: [
      {
        key: 'addresses',
        label: 'Addresses',
        listItems: [
          {
            key: 'city',
            label: 'City',
          },
          {
            key: 'country',
            label: 'Country',
          },
          {
            key: 'country_code',
            label: 'Country code',
            description: 'The country as the card holds it, left exactly as WhatsApp sent it: it describes a postal address rather than a routing destination.',
          },
          {
            key: 'state',
            label: 'State',
          },
          {
            key: 'street',
            label: 'Street',
          },
          {
            key: 'type',
            label: 'Type',
            description: 'The label attached to this value, for example `CELL`, `Home` or `iPhone`. Free text: WhatsApp defines no vocabulary. A label on a received card is lowercased; one this workspace sent reads back exactly as sent.',
          },
          {
            key: 'zip',
            label: 'Zip',
          },
        ],
      },
      {
        key: 'birthday',
        label: 'Birthday',
        description: 'The contact\'s birthday, which WhatsApp sends as `YYYY-MM-DD`. Passed through as text rather than typed as a date: the value comes off the contact\'s own device unvalidated, and a card we could not parse would otherwise have to lose the field or fail the whole read.',
      },
      {
        key: 'emails',
        label: 'Emails',
        listItems: [
          {
            key: 'email',
            label: 'Email',
          },
          {
            key: 'type',
            label: 'Type',
            description: 'The label attached to this value, for example `CELL`, `Home` or `iPhone`. Free text: WhatsApp defines no vocabulary. A label on a received card is lowercased; one this workspace sent reads back exactly as sent.',
          },
        ],
      },
      {
        key: 'name',
        label: 'Name',
        description: 'The contact\'s name, when the card carries one.',
        children: [
          {
            key: 'first_name',
            label: 'First name',
          },
          {
            key: 'formatted_name',
            label: 'Formatted name',
            description: 'The whole name as the contact\'s device renders it.',
          },
          {
            key: 'last_name',
            label: 'Last name',
          },
          {
            key: 'middle_name',
            label: 'Middle name',
          },
          {
            key: 'prefix',
            label: 'Prefix',
          },
          {
            key: 'suffix',
            label: 'Suffix',
          },
        ],
      },
      {
        key: 'org',
        label: 'Org',
        description: 'Where the contact works, when the card carries it.',
        children: [
          {
            key: 'company',
            label: 'Company',
          },
          {
            key: 'department',
            label: 'Department',
          },
          {
            key: 'title',
            label: 'Title',
          },
        ],
      },
      {
        key: 'origin',
        label: 'Origin',
        description: 'Why the card arrived. `contact_request` means the contact tapped a button this workspace sent asking for their number, which is the only signal that the message answers that ask; `other` means they shared a card in the chat. Open enum: treat an unrecognized value as a way of sharing added since. Set on a card the contact shared; absent on one this workspace sent.',
      },
      {
        key: 'phone_numbers',
        label: 'Phone numbers',
        description: 'The numbers on the card. A button tap carries the contact\'s own number here, which is the point of asking.',
        listItems: [
          {
            key: 'phone_number',
            label: 'Phone number',
            description: 'The number as the card holds it, normalized to E.164 where we can parse it. A card is whatever the contact\'s device stored, so a number that no country\'s numbering plan accepts, an extension among them, is passed through exactly as it arrived rather than dropped. Parse defensively: most values are E.164 and none is guaranteed to be.',
          },
          {
            key: 'type',
            label: 'Type',
            description: 'The label attached to this value, for example `CELL`, `Home` or `iPhone`. Free text: WhatsApp defines no vocabulary. A label on a received card is lowercased; one this workspace sent reads back exactly as sent.',
          },
        ],
      },
      {
        key: 'urls',
        label: 'Urls',
        listItems: [
          {
            key: 'type',
            label: 'Type',
            description: 'The label attached to this value, for example `CELL`, `Home` or `iPhone`. Free text: WhatsApp defines no vocabulary. A label on a received card is lowercased; one this workspace sent reads back exactly as sent.',
          },
          {
            key: 'url',
            label: 'URL',
            description: 'The address as the card holds it, which is often bare rather than a full URL, so it is passed through as text rather than validated.',
          },
        ],
      },
      {
        key: 'vcard',
        label: 'Vcard',
        description: 'The contact\'s card in vCard format. WhatsApp sends it on a card shared in the chat and omits it on a button tap, which carries the number alone. Set on a card the contact shared; absent on one this workspace sent.',
      },
    ],
  },
  {
    key: 'cost',
    label: 'Cost',
    description: 'What the message cost, split into Bird\'s charge and any third-party fees passed through. Null on an inbound message, which is never priced, on an outbound message that has not been priced yet, and on one rejected before pricing. The rate depends on the message category and the recipient\'s country.',
    children: [
      { key: 'amount', label: 'Amount', description: 'Total cost of the message.' },
      { key: 'currency_code', label: 'Currency', description: 'Currency of the amounts, for example USD.' },
      { key: 'transaction_amount', label: 'Bird charge', description: 'The part of the cost charged by Bird.' },
      { key: 'passthrough_amount', label: 'Passthrough amount', description: 'Third-party fees passed through, or null when there are none.' },
    ],
  },
  {
    key: 'created_at',
    label: 'Created at',
    format: 'datetime',
    description: 'When the message was accepted for delivery.',
  },
  {
    key: 'delivered_at',
    label: 'Delivered at',
    description: 'When delivery was confirmed. Null until then.',
  },
  {
    key: 'delivered_count',
    label: 'Delivered count',
    format: 'number',
    description: 'How many of the `recipient_count` recipients WhatsApp has confirmed the message reached. A recipient who reported only a read counts here too: WhatsApp skips the delivery receipt when someone is already looking at the chat, so waiting for one would leave that person uncounted for ever.  Absent on a one-to-one message, which has no fan-out to count, and on a group message with no `recipient_count` to count against.',
  },
  {
    key: 'direction',
    label: 'Direction',
    description: 'Whether the message was sent by the business (`outbound`) or received from the contact (`inbound`).',
  },
  {
    key: 'document',
    label: 'Document',
    description: 'Document the message carried.',
    children: [
      {
        key: 'caption',
        label: 'Caption',
        description: 'Text shown beneath the document. Absent when the sender wrote none.',
      },
      {
        key: 'filename',
        label: 'Filename',
        description: 'The sender\'s own name for the file.',
      },
      {
        key: 'id',
        label: 'ID',
        description: 'ID of the stored file, to pass as `media_id` when fetching it. Absent on an outbound message, whose file we never stored.',
      },
      {
        key: 'mime_type',
        label: 'Mime type',
        description: 'Media type WhatsApp reported for the file, for example `image/jpeg`. Absent on outbound messages.',
      },
      {
        key: 'url',
        label: 'URL',
        description: 'Where to fetch the media. On an inbound message this is a Bird URL you fetch with your API key; it is absent when the file could not be retrieved from WhatsApp. It stays populated after the stored bytes expire, and the link returns `410` from then on. On an outbound message it is the URL the sender supplied, whose availability is the sender\'s to guarantee.',
      },
    ],
  },
  {
    key: 'from',
    label: 'From',
    description: 'Sender of the message. On outbound messages, the business number it was sent from; on inbound, the WhatsApp contact.',
    children: [
      {
        key: 'bsuid',
        label: 'Bsuid',
        description: 'Business-scoped user ID, Meta\'s identifier for the WhatsApp user. Present only on the WhatsApp-user side of the message.',
      },
      {
        key: 'display_name',
        label: 'Display name',
        description: 'Present only on a message received from a WhatsApp user, on `from`; never on an outbound send\'s `to`, where the profile is not known. Absent when the message carries no profile, and on a message received before this workspace started recording them.',
      },
      {
        key: 'group_id',
        label: 'Group ID',
        description: 'The group this address was addressed as, or reached through. It appears on a message\'s `to` and nowhere else: never on `from`, and never on an event\'s `recipient`. Outbound, it stands in for the recipient, because a group send names no single phone number. Inbound, it qualifies one: `to` carries the business `phone_number` that received the message and the group it arrived through, while `from` stays the participant who wrote it. Its presence on `to` is what tells a group message from a one-to-one one, in either direction.',
      },
      {
        key: 'phone_number',
        label: 'Phone number',
        description: 'Phone number in E.164 format, when known.',
      },
      {
        key: 'username',
        label: 'Username',
        description: 'Present only on a message received from a WhatsApp user, on `from`; never on an outbound send\'s `to`, where the profile is not known. Absent when the contact has not adopted one, and on a message received before this workspace started recording them. Same form as a number\'s own username (`WhatsAppNumberProfile.username`), without a leading `@`; a message cannot be addressed by it.',
      },
    ],
  },
  {
    key: 'id',
    label: 'ID',
    description: 'ID of the message, assigned when the send is accepted. Pass it as `message_id` to the get-message and list-events endpoints.',
  },
  {
    key: 'image',
    label: 'Image',
    description: 'Image the message carried.',
    children: [
      {
        key: 'caption',
        label: 'Caption',
        description: 'Text shown beneath the image. Absent when the sender wrote none.',
      },
      {
        key: 'id',
        label: 'ID',
        description: 'ID of the stored file, to pass as `media_id` when fetching it. Absent on an outbound message, whose file we never stored.',
      },
      {
        key: 'mime_type',
        label: 'Mime type',
        description: 'Media type WhatsApp reported for the file, for example `image/jpeg`. Absent on outbound messages.',
      },
      {
        key: 'url',
        label: 'URL',
        description: 'Where to fetch the media. On an inbound message this is a Bird URL you fetch with your API key; it is absent when the file could not be retrieved from WhatsApp. It stays populated after the stored bytes expire, and the link returns `410` from then on. On an outbound message it is the URL the sender supplied, whose availability is the sender\'s to guarantee.',
      },
    ],
  },
  {
    key: 'in_reply_to_message_id',
    label: 'In reply to message ID',
    description: 'The message this one answers. On an inbound message it is what WhatsApp reports as the reply\'s target: a tap on a button or a list row, and equally a text or media message the contact sent as a quoted reply. An outbound message echoes the `in_reply_to_message_id` it was sent with. Absent when the message answers nothing, and absent on an inbound message whose target we cannot match to a message we hold, which is the case for one sent before this workspace started recording them or one already past the 15-day window we keep provider ids for.',
  },
  {
    key: 'interactive',
    label: 'Interactive',
    description: 'Interactive content the message carried. Outbound only: a contact cannot send one. A tap on a reply button or a list row reads back as `interactive_reply` on the contact\'s inbound message; a `cta_url` link sends nothing back, and the two request kinds are answered by an inbound `location` or `contact_cards` message.',
    children: [
      {
        key: 'body_text',
        label: 'Body text',
        description: 'The message\'s main text.',
      },
      {
        key: 'buttons',
        label: 'Buttons',
        description: 'The buttons the message offered, in the order shown.',
        listItems: [
          {
            key: 'cta_url',
            label: 'Cta URL',
            description: 'The button\'s label and the address it opens.',
            children: [
              {
                key: 'text',
                label: 'Text',
                description: 'The button\'s label.',
              },
              {
                key: 'url',
                label: 'URL',
                description: 'The address the button opens, as the send supplied it.',
              },
            ],
          },
          {
            key: 'quick_reply',
            label: 'Quick reply',
            description: 'The button\'s label and the handle it sends back.',
            children: [
              {
                key: 'slug',
                label: 'Slug',
                description: 'The handle the button carries back, never shown to the recipient. On a tap on a template\'s quick-reply button, it is the payload that template declared.',
              },
              {
                key: 'text',
                label: 'Text',
                description: 'The label the recipient saw.',
              },
            ],
          },
          {
            key: 'type',
            label: 'Type',
            description: 'Which kind of button this is, and which field carries it.',
          },
        ],
      },
      {
        key: 'cards',
        label: 'Cards',
        description: 'The cards the message offered, in the order they appeared, left to right.',
        listItems: [
          {
            key: 'body_text',
            label: 'Body text',
            description: 'The card\'s own text. Absent when the card carried none.',
          },
          {
            key: 'buttons',
            label: 'Buttons',
            description: 'The buttons the card offered, in the order shown.',
            listItems: [
              {
                key: 'cta_url',
                label: 'Cta URL',
                description: 'The button\'s label and the address it opens.',
                children: [
                  {
                    key: 'text',
                    label: 'Text',
                    description: 'The button\'s label.',
                  },
                  {
                    key: 'url',
                    label: 'URL',
                    description: 'The address the button opens, as the send supplied it.',
                  },
                ],
              },
              {
                key: 'quick_reply',
                label: 'Quick reply',
                description: 'The button\'s label and the handle it sends back.',
                children: [
                  {
                    key: 'slug',
                    label: 'Slug',
                    description: 'The handle the button carries back, never shown to the recipient. On a tap on a template\'s quick-reply button, it is the payload that template declared.',
                  },
                  {
                    key: 'text',
                    label: 'Text',
                    description: 'The label the recipient saw.',
                  },
                ],
              },
              {
                key: 'type',
                label: 'Type',
                description: 'Which kind of button this is, and which field carries it.',
              },
            ],
          },
          {
            key: 'header',
            label: 'Header',
            description: 'The image or video shown at the top of the card.',
            children: [
              {
                key: 'text',
                label: 'Text',
                description: 'The line of text shown above the body.',
              },
              {
                key: 'type',
                label: 'Type',
                description: 'Which kind of header this is, and which field carries it.',
              },
              {
                key: 'url',
                label: 'URL',
                description: 'The URL of the file shown above the body, as the send supplied it. Interactive content is outbound only, so Bird neither stores nor proxies the file.',
              },
            ],
          },
        ],
      },
      {
        key: 'cta_url',
        label: 'Cta URL',
        description: 'The link button the message offered.',
        children: [
          {
            key: 'text',
            label: 'Text',
            description: 'The button\'s label.',
          },
          {
            key: 'url',
            label: 'URL',
            description: 'The address the button opens, as the send supplied it.',
          },
        ],
      },
      {
        key: 'footer_text',
        label: 'Footer text',
        description: 'The small print below the body. Absent when the message carried none.',
      },
      {
        key: 'header',
        label: 'Header',
        description: 'What was shown above the body. Absent when the message carried no header.',
        children: [
          {
            key: 'text',
            label: 'Text',
            description: 'The line of text shown above the body.',
          },
          {
            key: 'type',
            label: 'Type',
            description: 'Which kind of header this is, and which field carries it.',
          },
          {
            key: 'url',
            label: 'URL',
            description: 'The URL of the file shown above the body, as the send supplied it. Interactive content is outbound only, so Bird neither stores nor proxies the file.',
          },
        ],
      },
      {
        key: 'list',
        label: 'List',
        description: 'The menu the message offered.',
        children: [
          {
            key: 'button_text',
            label: 'Button text',
            description: 'The label of the button that opens the menu.',
          },
          {
            key: 'sections',
            label: 'Sections',
            description: 'The groups of options in the menu, in the order shown.',
            listItems: [
              {
                key: 'rows',
                label: 'Rows',
                description: 'The options in this group, in the order shown.',
                listItems: [
                  {
                    key: 'description',
                    label: 'Description',
                    description: 'The second line under the label. Absent when the row carried none.',
                  },
                  {
                    key: 'slug',
                    label: 'Slug',
                    description: 'The handle the row carries back, never shown to the recipient.',
                  },
                  {
                    key: 'text',
                    label: 'Text',
                    description: 'The row\'s label, shown as its title in the menu.',
                  },
                ],
              },
              {
                key: 'title',
                label: 'Title',
                description: 'The group\'s heading, shown above its rows.',
              },
            ],
          },
        ],
      },
      {
        key: 'type',
        label: 'Type',
        description: 'Which kind of interactive message this is, and which field carries it.',
      },
    ],
  },
  {
    key: 'interactive_reply',
    label: 'Interactive reply',
    description: 'What the contact tapped, on a message answering an interactive message or a template\'s quick-reply button. Inbound only.',
    children: [
      {
        key: 'button',
        label: 'Button',
        description: 'The button the contact tapped, as you declared it. On a reply to a template\'s quick-reply button, `slug` is the button\'s payload, which WhatsApp sets to the button\'s own label.',
        children: [
          {
            key: 'slug',
            label: 'Slug',
            description: 'The handle the button carries back, never shown to the recipient. On a tap on a template\'s quick-reply button, it is the payload that template declared.',
          },
          {
            key: 'text',
            label: 'Text',
            description: 'The label the recipient saw.',
          },
        ],
      },
      {
        key: 'list',
        label: 'List',
        description: 'The row the contact chose, as you declared it. `description` is present only when the row carried one.',
        children: [
          {
            key: 'description',
            label: 'Description',
            description: 'The second line under the label. Absent when the row carried none.',
          },
          {
            key: 'slug',
            label: 'Slug',
            description: 'The handle the row carries back, never shown to the recipient.',
          },
          {
            key: 'text',
            label: 'Text',
            description: 'The row\'s label, shown as its title in the menu.',
          },
        ],
      },
      {
        key: 'type',
        label: 'Type',
        description: 'Which kind of tap this reply came from, and which field carries it.',
      },
    ],
  },
  {
    key: 'last_error',
    label: 'Last error',
    description: 'Failure detail for a message that did not reach the recipient. Present only when the message failed or was rejected.',
  },
  {
    key: 'location',
    label: 'Location',
    description: 'Location the message carried.',
    children: [
      {
        key: 'address',
        label: 'Address',
        description: 'Street address of the place. Shown only when `name` is also set.',
      },
      {
        key: 'latitude',
        label: 'Latitude',
        format: 'number',
        description: 'Latitude in decimal degrees.',
      },
      {
        key: 'longitude',
        label: 'Longitude',
        format: 'number',
        description: 'Longitude in decimal degrees.',
      },
      {
        key: 'name',
        label: 'Name',
        description: 'Name of the place. Absent when the sender shared a plain pin.',
      },
      {
        key: 'url',
        label: 'URL',
        description: 'Link to the place, which WhatsApp includes mainly for business locations. Present on an inbound message when the sender\'s client supplied one, and absent on a message you sent, since sending a location does not support this field.',
      },
    ],
  },
  {
    key: 'metadata',
    label: 'Metadata',
    description: 'Arbitrary JSON metadata stored on the message.',
  },
  {
    key: 'reactions',
    label: 'Reactions',
    description: 'Emoji reactions standing on this message right now, one per sender. Absent when the message has none. A reaction that was replaced by a different emoji, or taken back, is not listed; the message\'s reaction log keeps that history. WhatsApp accepts a reaction on a message up to 30 days old, and we keep provider ids for 15, so a reaction placed on a message older than that cannot be matched to it and does not appear here.',
    listItems: [
      {
        key: 'emoji',
        label: 'Emoji',
        description: 'The emoji, as WhatsApp sent it. It is not normalized, so two emoji that render identically can differ byte for byte and compare unequal.',
      },
      {
        key: 'from',
        label: 'From',
        description: 'Who reacted. On a group message this is what tells one participant\'s reaction from another\'s. On a one-to-one message it is your business number on a reaction you placed and the contact on one they placed, which is why it is here rather than inferred from the message\'s `direction`.',
        children: [
          {
            key: 'bsuid',
            label: 'Bsuid',
            description: 'Business-scoped user ID, Meta\'s identifier for the WhatsApp user. Present only on the WhatsApp-user side of the message.',
          },
          {
            key: 'display_name',
            label: 'Display name',
            description: 'Present only on a message received from a WhatsApp user, on `from`; never on an outbound send\'s `to`, where the profile is not known. Absent when the message carries no profile, and on a message received before this workspace started recording them.',
          },
          {
            key: 'group_id',
            label: 'Group ID',
            description: 'The group this address was addressed as, or reached through. It appears on a message\'s `to` and nowhere else: never on `from`, and never on an event\'s `recipient`. Outbound, it stands in for the recipient, because a group send names no single phone number. Inbound, it qualifies one: `to` carries the business `phone_number` that received the message and the group it arrived through, while `from` stays the participant who wrote it. Its presence on `to` is what tells a group message from a one-to-one one, in either direction.',
          },
          {
            key: 'phone_number',
            label: 'Phone number',
            description: 'Phone number in E.164 format, when known.',
          },
          {
            key: 'username',
            label: 'Username',
            description: 'Present only on a message received from a WhatsApp user, on `from`; never on an outbound send\'s `to`, where the profile is not known. Absent when the contact has not adopted one, and on a message received before this workspace started recording them. Same form as a number\'s own username (`WhatsAppNumberProfile.username`), without a leading `@`; a message cannot be addressed by it.',
          },
        ],
      },
    ],
  },
  {
    key: 'read_at',
    label: 'Read at',
    description: 'When the message was read. On an outbound message this is the recipient opening it. On an inbound one it is when Bird acknowledged the message to WhatsApp for the business, which a read receipt sets. Null until then.',
  },
  {
    key: 'read_count',
    label: 'Read count',
    format: 'number',
    description: 'How many of the `recipient_count` recipients have opened the message. Read receipts do not move `status`, which has no `read` value; they surface here and in `read_at`.  Absent on a one-to-one message, which has no fan-out to count, and on a group message with no `recipient_count` to count against.',
  },
  {
    key: 'recipient_count',
    label: 'Recipient count',
    format: 'number',
    description: 'How many recipients a group send was addressed to, taken when the send was accepted. It is the group\'s membership at that moment, not its membership now: someone joining through the invite link while the message is in flight does not receive it and does not change this count.  Absent on a one-to-one message, along with `delivered_count` and `read_count`. A message with one recipient has no fan-out to report, and its delivery is what `status`, `delivered_at` and `read_at` already say. Absent for the same reason on a group message sent before Bird recorded the count, and on a send to a group nobody had joined yet: there is no denominator to report, and none can be recovered after the fact, since membership has moved on. `to.group_id` is what tells a group message from a one-to-one one in every case, including those two. With no denominator to resolve against, `status` is read as stored, the way a one-to-one message\'s is: it reaches `sent` when the message is handed to WhatsApp and stops there, because delivery is confirmed per participant and a send with no participants collects no confirmations.  It is also the denominator `status` is resolved against: on a group message `status` reports the furthest point *every* recipient has reached, so it turns `delivered` only once `delivered_count` equals this number, and stays `sent` while some have confirmed and others have not. `failed` and `rejected` are never per recipient: there is one hand-off to the WhatsApp network and one way for that to be refused. `delivered_at` and `read_at` are the first recipient\'s, not the last.',
  },
  {
    key: 'sent_at',
    label: 'Sent at',
    description: 'When the message was handed to the WhatsApp network. Null until then.',
  },
  {
    key: 'status',
    label: 'Status',
  },
  {
    key: 'sticker',
    label: 'Sticker',
    description: 'Sticker the message carried.',
    children: [
      {
        key: 'animated',
        label: 'Animated',
        format: 'boolean',
        description: 'Whether the sticker is animated. Absent on an outbound message.',
      },
      {
        key: 'id',
        label: 'ID',
        description: 'ID of the stored file, to pass as `media_id` when fetching it. Absent on an outbound message, whose file we never stored.',
      },
      {
        key: 'mime_type',
        label: 'Mime type',
        description: 'Media type WhatsApp reported for the file, for example `image/jpeg`. Absent on outbound messages.',
      },
      {
        key: 'url',
        label: 'URL',
        description: 'Where to fetch the media. On an inbound message this is a Bird URL you fetch with your API key; it is absent when the file could not be retrieved from WhatsApp. It stays populated after the stored bytes expire, and the link returns `410` from then on. On an outbound message it is the URL the sender supplied, whose availability is the sender\'s to guarantee.',
      },
    ],
  },
  {
    key: 'tags',
    label: 'Tags',
    description: 'Structured `{name, value}` filter labels applied to this message.',
    listItems: [
      {
        key: 'name',
        label: 'Name',
        description: 'Tag name. ASCII letters, digits, underscore, and hyphen only. Case-sensitive. Maximum 32 characters.',
      },
      {
        key: 'value',
        label: 'Value',
        description: 'Tag value. ASCII letters, digits, underscore, and hyphen only. Case-sensitive. Maximum 64 characters.',
      },
    ],
  },
  {
    key: 'template',
    label: 'Template',
    description: 'The template the message was sent from. For authentication templates the filled-in values are not returned.',
    children: [
      {
        key: 'category',
        label: 'Category',
        description: 'The category this message was priced at, recorded as it stood when the message was sent. For a template you authored this is the category Meta applies to the language the send resolved to, which can differ from the category declared on the template: Meta categorizes each language separately and may move one. A built-in `bird_` template is priced at the single category the built-in declares, the same in every language.',
      },
      {
        key: 'components',
        label: 'Components',
        description: 'The values that filled the template\'s placeholders. Empty for an authentication template, whose content is never returned.',
        listItems: [
          {
            key: 'cards',
            label: 'Cards',
            description: 'The values that fill each card of a carousel. Send it only on a `carousel` part. A carousel sends exactly the number of cards its template was approved with, so every card needs an entry.',
            listItems: [
              {
                key: 'components',
                label: 'Components',
                description: 'The values that fill this card\'s blocks.',
                listItems: [
                  {
                    key: 'parameters',
                    label: 'Parameters',
                    description: 'The values that fill this part\'s placeholders, in placeholder order.',
                    listItems: [
                      {
                        key: 'location',
                        label: 'Location',
                        description: 'The point on the map a location header opens. Send it on a `location` parameter.',
                        children: [
                          {
                            key: 'address',
                            label: 'Address',
                            description: 'Street address of the place. Shown only when `name` is also set.',
                          },
                          {
                            key: 'latitude',
                            label: 'Latitude',
                            format: 'number',
                            description: 'Latitude in decimal degrees.',
                          },
                          {
                            key: 'longitude',
                            label: 'Longitude',
                            format: 'number',
                            description: 'Longitude in decimal degrees.',
                          },
                          {
                            key: 'name',
                            label: 'Name',
                            description: 'Name of the place, shown above the address.',
                          },
                        ],
                      },
                      {
                        key: 'name',
                        label: 'Name',
                        description: 'Required when the template declares named parameters: the placeholder this value fills (for example `first_name`), matching exactly one of the names the template declares. Name every parameter in that case; order does not matter once names are supplied. Omit this field for a positional template, which takes its values in `{{n}}` order instead. Sending the wrong set of names, or leaving one out that the template requires, returns a `422` `WhatsAppTemplateParameterMismatch`.',
                      },
                      {
                        key: 'text',
                        label: 'Text',
                        description: 'The value substituted into the placeholder, as a plain string. Send it on a `text` parameter.',
                      },
                      {
                        key: 'type',
                        label: 'Type',
                        description: 'The kind of value this parameter carries, which decides which of the fields below to send.',
                      },
                      {
                        key: 'url',
                        label: 'URL',
                        description: 'Public `https` URL of the file a media header shows. Send it on an `image`, `video`, `gif` or `document` parameter. WhatsApp fetches it at send time, so it must still be reachable then, the same way a free-form media message\'s `url` must.',
                      },
                    ],
                  },
                  {
                    key: 'type',
                    label: 'Type',
                    description: 'Which part of the card this fills in.  - `header`: the card\'s image or video. - `body`: its text. - `button`: a button\'s variable.',
                  },
                ],
              },
            ],
          },
          {
            key: 'parameters',
            label: 'Parameters',
            description: 'The values that fill this part\'s placeholders. A positional template takes them in `{{n}}` placeholder order; a template with named parameters requires each parameter\'s `name` to match one the template declares, and order then carries no meaning. Send it on every part except `carousel`, which carries its values on `cards`. Send no `button` part at all for a button that takes no value, such as a `quick_reply` or `request_contact_info` button, or a `url` button whose address has no placeholder: a part the template has no slot for is refused here, before the message is sent and charged.',
            listItems: [
              {
                key: 'location',
                label: 'Location',
                description: 'The point on the map a location header opens. Send it on a `location` parameter.',
                children: [
                  {
                    key: 'address',
                    label: 'Address',
                    description: 'Street address of the place. Shown only when `name` is also set.',
                  },
                  {
                    key: 'latitude',
                    label: 'Latitude',
                    format: 'number',
                    description: 'Latitude in decimal degrees.',
                  },
                  {
                    key: 'longitude',
                    label: 'Longitude',
                    format: 'number',
                    description: 'Longitude in decimal degrees.',
                  },
                  {
                    key: 'name',
                    label: 'Name',
                    description: 'Name of the place, shown above the address.',
                  },
                ],
              },
              {
                key: 'name',
                label: 'Name',
                description: 'Required when the template declares named parameters: the placeholder this value fills (for example `first_name`), matching exactly one of the names the template declares. Name every parameter in that case; order does not matter once names are supplied. Omit this field for a positional template, which takes its values in `{{n}}` order instead. Sending the wrong set of names, or leaving one out that the template requires, returns a `422` `WhatsAppTemplateParameterMismatch`.',
              },
              {
                key: 'text',
                label: 'Text',
                description: 'The value substituted into the placeholder, as a plain string. Send it on a `text` parameter.',
              },
              {
                key: 'type',
                label: 'Type',
                description: 'The kind of value this parameter carries, which decides which of the fields below to send.',
              },
              {
                key: 'url',
                label: 'URL',
                description: 'Public `https` URL of the file a media header shows. Send it on an `image`, `video`, `gif` or `document` parameter. WhatsApp fetches it at send time, so it must still be reachable then, the same way a free-form media message\'s `url` must.',
              },
            ],
          },
          {
            key: 'type',
            label: 'Type',
            description: 'Which part of the template this fills in.  - `body`: the main text. - `button`: a button\'s variable. - `header`: the header\'s text, media or location. - `carousel`: the cards.',
          },
        ],
      },
      {
        key: 'language',
        label: 'Language',
        description: 'The canonical BCP-47 tag of the template variant that was sent.',
      },
      {
        key: 'slug',
        label: 'Slug',
        description: 'The template\'s stable handle (for example `bird_otp`).',
      },
    ],
  },
  {
    key: 'text',
    label: 'Text',
    description: 'Text the message carried.',
    children: [
      {
        key: 'body',
        label: 'Body',
        description: 'The message text.',
      },
    ],
  },
  {
    key: 'to',
    label: 'To',
    description: 'Recipient of the message. On outbound messages, the WhatsApp contact; on inbound, the business number.',
    children: [
      {
        key: 'bsuid',
        label: 'Bsuid',
        description: 'Business-scoped user ID, Meta\'s identifier for the WhatsApp user. Present only on the WhatsApp-user side of the message.',
      },
      {
        key: 'display_name',
        label: 'Display name',
        description: 'Present only on a message received from a WhatsApp user, on `from`; never on an outbound send\'s `to`, where the profile is not known. Absent when the message carries no profile, and on a message received before this workspace started recording them.',
      },
      {
        key: 'group_id',
        label: 'Group ID',
        description: 'The group this address was addressed as, or reached through. It appears on a message\'s `to` and nowhere else: never on `from`, and never on an event\'s `recipient`. Outbound, it stands in for the recipient, because a group send names no single phone number. Inbound, it qualifies one: `to` carries the business `phone_number` that received the message and the group it arrived through, while `from` stays the participant who wrote it. Its presence on `to` is what tells a group message from a one-to-one one, in either direction.',
      },
      {
        key: 'phone_number',
        label: 'Phone number',
        description: 'Phone number in E.164 format, when known.',
      },
      {
        key: 'username',
        label: 'Username',
        description: 'Present only on a message received from a WhatsApp user, on `from`; never on an outbound send\'s `to`, where the profile is not known. Absent when the contact has not adopted one, and on a message received before this workspace started recording them. Same form as a number\'s own username (`WhatsAppNumberProfile.username`), without a leading `@`; a message cannot be addressed by it.',
      },
    ],
  },
  {
    key: 'unsupported',
    label: 'Unsupported',
    description: 'Set when the contact sent content we do not model, naming the WhatsApp content type so the message is not silently empty. Inbound only.',
    children: [
      {
        key: 'type',
        label: 'Type',
        description: 'The WhatsApp content type we did not model. `unsupported` is not a placeholder here: WhatsApp reports its own `unsupported` type for a message its own clients cannot render, and that arrives as this value. Open enum: WhatsApp adds content types over time, so treat an unrecognized value as a future type rather than an error.',
      },
    ],
  },
  {
    key: 'video',
    label: 'Video',
    description: 'Video the message carried.',
    children: [
      {
        key: 'caption',
        label: 'Caption',
        description: 'Text shown beneath the video. Absent when the sender wrote none.',
      },
      {
        key: 'id',
        label: 'ID',
        description: 'ID of the stored file, to pass as `media_id` when fetching it. Absent on an outbound message, whose file we never stored.',
      },
      {
        key: 'mime_type',
        label: 'Mime type',
        description: 'Media type WhatsApp reported for the file, for example `image/jpeg`. Absent on outbound messages.',
      },
      {
        key: 'url',
        label: 'URL',
        description: 'Where to fetch the media. On an inbound message this is a Bird URL you fetch with your API key; it is absent when the file could not be retrieved from WhatsApp. It stays populated after the stored bytes expire, and the link returns `410` from then on. On an outbound message it is the URL the sender supplied, whose availability is the sender\'s to guarantee.',
      },
    ],
  },
];

const verificationFields: OutputSchemaField[] = [
  {
    key: 'channels',
    label: 'Channels',
    description: 'The channels this verification uses to deliver the passcode, in attempt order: the first entry is tried first and later entries are fallbacks. An email recipient is verified over email; a phone recipient is verified over the phone channels enabled for its destination country, in the order that country\'s configuration sets.',
    listItems: [
      {
        key: 'channel',
        label: 'Channel',
        description: 'The channel a passcode is delivered over. Open enum: new channels may be added over time, so treat any unrecognized value as a future channel rather than an error.',
      },
    ],
  },
  {
    key: 'created_at',
    label: 'Created at',
    format: 'datetime',
  },
  {
    key: 'expires_at',
    label: 'Expires at',
    format: 'datetime',
    description: 'When the verification expires if no correct passcode is submitted first. After this time its status reports `expired`.',
  },
  {
    key: 'id',
    label: 'ID',
  },
  {
    key: 'last_channel',
    label: 'Last channel',
    description: 'The channel the most recent passcode was sent on, or `null` before the first send. Open enum; new channels may be added over time, so treat any unrecognized value as a future channel rather than an error.',
  },
  {
    key: 'metadata',
    label: 'Metadata',
    description: 'The key/value pairs attached when the verification was created.',
  },
  {
    key: 'reason',
    label: 'Reason',
    description: 'Why the verification reached its final state, or `null` while `pending` and once `verified`. See the enum for the values it can take.',
  },
  {
    key: 'status',
    label: 'Status',
    description: 'The verification\'s current state:  - `pending`: Awaiting a correct passcode. - `verified`: A correct passcode was submitted. - `failed`: The verification cannot be completed. Either too many   incorrect passcodes were submitted, or no planned channel could   deliver one. Read `reason` to tell those apart. - `expired`: The validity window elapsed before a correct passcode. - `canceled`: The verification was canceled before completion. - `blocked`: A fraud or abuse control stopped the verification.',
  },
  {
    key: 'to',
    label: 'To',
    description: 'The recipient to verify. Provide an `email`, a `phone_number`, or both; at least one is required. The addresses also identify the verification: a check must supply exactly the set used on the create call, so a verification created with both addresses is not found by either one alone.',
    children: [
      {
        key: 'email',
        label: 'Email',
        description: 'The recipient\'s email address. Case does not matter; the address is lowercased before use.',
      },
      {
        key: 'phone_number',
        label: 'Phone number',
        description: 'The recipient\'s phone number in E.164 format, with the leading `+` and country code (for example `+14155550100`). A number in any other format is rejected as an invalid recipient (`422`).',
      },
    ],
  },
  {
    key: 'updated_at',
    label: 'Updated at',
    format: 'datetime',
  },
  {
    key: 'verified_at',
    label: 'Verified at',
    description: 'When the verification was completed, or `null` if it is not yet verified.',
  },
];

const verificationCheckFields: OutputSchemaField[] = [
  {
    key: 'attempts_remaining',
    label: 'Attempts remaining',
    description: 'The number of check attempts left while the verification is still pending, or `null` once it has reached a final state.',
  },
  {
    key: 'reason',
    label: 'Reason',
    description: 'Why the check did not succeed:  - `incorrect_code`: The passcode was wrong and attempts remain. - `expired`: The validity window elapsed. - `attempts_exhausted`: Too many incorrect attempts were submitted.  `null` when `success` is `true`. Treat unrecognized values as reasons added later.',
  },
  {
    key: 'success',
    label: 'Success',
    format: 'boolean',
    description: 'Whether the submitted passcode verified this verification. `true` means the passcode was correct and the verification is now complete; `false` means it did not verify, and `reason` says why. A verification that has already reached a final state is no longer checkable and returns `404`.',
  },
  {
    key: 'verification',
    label: 'Verification',
    children: [
      {
        key: 'channels',
        label: 'Channels',
        description: 'The channels this verification uses to deliver the passcode, in attempt order: the first entry is tried first and later entries are fallbacks. An email recipient is verified over email; a phone recipient is verified over the phone channels enabled for its destination country, in the order that country\'s configuration sets.',
        listItems: [
          {
            key: 'channel',
            label: 'Channel',
            description: 'The channel a passcode is delivered over. Open enum: new channels may be added over time, so treat any unrecognized value as a future channel rather than an error.',
          },
        ],
      },
      {
        key: 'created_at',
        label: 'Created at',
        format: 'datetime',
      },
      {
        key: 'expires_at',
        label: 'Expires at',
        format: 'datetime',
        description: 'When the verification expires if no correct passcode is submitted first. After this time its status reports `expired`.',
      },
      {
        key: 'id',
        label: 'ID',
      },
      {
        key: 'last_channel',
        label: 'Last channel',
        description: 'The channel the most recent passcode was sent on, or `null` before the first send. Open enum; new channels may be added over time, so treat any unrecognized value as a future channel rather than an error.',
      },
      {
        key: 'metadata',
        label: 'Metadata',
        description: 'The key/value pairs attached when the verification was created.',
      },
      {
        key: 'reason',
        label: 'Reason',
        description: 'Why the verification reached its final state, or `null` while `pending` and once `verified`. See the enum for the values it can take.',
      },
      {
        key: 'status',
        label: 'Status',
        description: 'The verification\'s current state:  - `pending`: Awaiting a correct passcode. - `verified`: A correct passcode was submitted. - `failed`: The verification cannot be completed. Either too many   incorrect passcodes were submitted, or no planned channel could   deliver one. Read `reason` to tell those apart. - `expired`: The validity window elapsed before a correct passcode. - `canceled`: The verification was canceled before completion. - `blocked`: A fraud or abuse control stopped the verification.',
      },
      {
        key: 'to',
        label: 'To',
        description: 'The recipient to verify. Provide an `email`, a `phone_number`, or both; at least one is required. The addresses also identify the verification: a check must supply exactly the set used on the create call, so a verification created with both addresses is not found by either one alone.',
        children: [
          {
            key: 'email',
            label: 'Email',
            description: 'The recipient\'s email address. Case does not matter; the address is lowercased before use.',
          },
          {
            key: 'phone_number',
            label: 'Phone number',
            description: 'The recipient\'s phone number in E.164 format, with the leading `+` and country code (for example `+14155550100`). A number in any other format is rejected as an invalid recipient (`422`).',
          },
        ],
      },
      {
        key: 'updated_at',
        label: 'Updated at',
        format: 'datetime',
      },
      {
        key: 'verified_at',
        label: 'Verified at',
        description: 'When the verification was completed, or `null` if it is not yet verified.',
      },
    ],
  },
];

const cursorFields: OutputSchemaField[] = [
  {
    key: 'next_cursor',
    label: 'Next cursor',
    description: 'Cursor for the next page. Pass back as `starting_after` to advance forward. `null` when no next page exists.',
  },
  {
    key: 'prev_cursor',
    label: 'Previous cursor',
    description: 'Cursor for the previous page. Pass back as `ending_before` to step backward. `null` when no previous page exists.',
  },
  {
    key: 'refresh_cursor',
    label: 'Refresh cursor',
    description: 'Refresh anchor, the first row of this response. Pass back as `ending_before` to fetch what precedes it in the current sort order. On a newest-first sort those are the items that have appeared since; on any other sort they are the items that sort earlier, so refreshing such a list means re-fetching it instead. Non-`null` whenever `data` is non-empty; `null` only on an empty page. Distinct from `prev_cursor`.',
  },
];

export const birdOutputSchemas = {
  emailMessage: { fields: emailMessageFields },
  emailList: listSchema({ items: emailMessageFields, description: 'Page of message objects.' }),
  inboundEmailList: listSchema({ items: inboundEmailFields, description: 'Page of received emails, newest first.' }),
  smsMessage: { fields: smsMessageFields },
  smsList: listSchema({ items: smsMessageFields, description: 'Page of SMS messages, newest first.' }),
  whatsappMessage: { fields: whatsappMessageFields },
  whatsappList: listSchema({ items: whatsappMessageFields, description: 'Page of WhatsApp messages, newest first.' }),
  verification: { fields: verificationFields },
  verificationCheck: { fields: verificationCheckFields },
};

