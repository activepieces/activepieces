import { OutputSchema } from '@activepieces/pieces-framework';

type Fields = OutputSchema['fields'];

const trackingFields: Fields = [
  { key: 'loads', label: 'Open Tracking', format: 'boolean' },
  { key: 'clicks', label: 'Click Tracking', format: 'boolean' },
];

const sentEmailFields: Fields = [
  { key: 'id', label: 'Email ID', description: 'ID of the first recipient\'s copy. Pass it as Email ID to other Emailit steps.' },
  { key: 'ids', label: 'Email IDs by Recipient', description: 'Recipient address to email ID. Only present with more than one recipient.', dynamicKey: true },
  { key: 'object', label: 'Object' },
  { key: 'message_id', label: 'Message-ID Header' },
  { key: 'from', label: 'From' },
  { key: 'to', label: 'To' },
  { key: 'cc', label: 'CC' },
  { key: 'bcc', label: 'BCC' },
  { key: 'subject', label: 'Subject' },
  { key: 'status', label: 'Status', description: 'accepted, or scheduled for a future send time.' },
  { key: 'scheduled_at', label: 'Scheduled At', format: 'datetime' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'tracking', label: 'Tracking', children: trackingFields },
];

const emailSummaryFields: Fields = [
  { key: 'id', label: 'Email ID' },
  { key: 'type', label: 'Type', description: 'outbound or inbound.' },
  { key: 'from', label: 'From' },
  { key: 'to', label: 'To' },
  { key: 'subject', label: 'Subject' },
  { key: 'status', label: 'Status' },
  { key: 'size', label: 'Size', format: 'filesize' },
  { key: 'scheduled_at', label: 'Scheduled At', format: 'datetime' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
  { key: 'meta', label: 'Metadata', dynamicKey: true },
];

const domainSummaryFields: Fields = [
  { key: 'id', label: 'Domain ID' },
  { key: 'name', label: 'Domain Name' },
  { key: 'verification_status', label: 'Verification Status', description: 'verified, pending or pending_review.' },
  { key: 'verified_at', label: 'Verified At', format: 'datetime' },
  { key: 'spf_status', label: 'SPF Status' },
  { key: 'dkim_status', label: 'DKIM Status' },
  { key: 'return_path_status', label: 'Return Path Status' },
  { key: 'dmarc_status', label: 'DMARC Status' },
  { key: 'tracking_status', label: 'Tracking Status' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
];

const domainFields: Fields = [
  ...domainSummaryFields,
  { key: 'dns_checked_at', label: 'DNS Checked At', format: 'datetime' },
  { key: 'manual_review_required', label: 'Manual Review Required', format: 'boolean' },
  { key: 'spf_error', label: 'SPF Error' },
  { key: 'dkim_error', label: 'DKIM Error' },
  { key: 'return_path_error', label: 'Return Path Error' },
  { key: 'dmarc_error', label: 'DMARC Error' },
  { key: 'track_loads', label: 'Open Tracking Default', format: 'number' },
  { key: 'track_clicks', label: 'Click Tracking Default', format: 'number' },
  {
    key: 'dns_records',
    label: 'DNS Records',
    labelKey: 'name',
    listItems: [
      { key: 'type', label: 'Type' },
      { key: 'name', label: 'Name' },
      { key: 'value', label: 'Value' },
      { key: 'priority', label: 'Priority', format: 'number' },
      { key: 'required', label: 'Required', format: 'boolean' },
      { key: 'status', label: 'Status' },
      { key: 'error', label: 'Error' },
    ],
  },
];

const usageFields: Fields = [
  { key: 'used', label: 'Used', format: 'number' },
  { key: 'limit', label: 'Limit', format: 'number' },
  { key: 'plan', label: 'Plan' },
];

const audienceFields: Fields = [
  { key: 'id', label: 'Audience ID' },
  { key: 'name', label: 'Name' },
  { key: 'subscribers_count', label: 'Subscribers', format: 'number' },
  { key: 'usage', label: 'Usage', children: usageFields },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

const subscriberFields: Fields = [
  { key: 'id', label: 'Subscriber ID', description: 'sub_… ID. Pass it as Subscriber to update or remove.' },
  { key: 'audience_id', label: 'Audience ID' },
  { key: 'contact_id', label: 'Contact ID' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'custom_fields', label: 'Custom Fields', dynamicKey: true },
  { key: 'subscribed', label: 'Subscribed', format: 'boolean' },
  { key: 'subscribed_at', label: 'Subscribed At', format: 'datetime' },
  { key: 'unsubscribed_at', label: 'Unsubscribed At', format: 'datetime' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

const contactFields: Fields = [
  { key: 'id', label: 'Contact ID' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'custom_fields', label: 'Custom Fields', dynamicKey: true },
  { key: 'unsubscribed', label: 'Unsubscribed', format: 'boolean' },
  {
    key: 'audiences',
    label: 'Audiences',
    labelKey: 'name',
    listItems: [
      { key: 'id', label: 'Audience ID' },
      { key: 'name', label: 'Audience Name' },
      { key: 'subscribed', label: 'Subscribed (list view)', format: 'boolean' },
      { key: 'subscriber', label: 'Membership', children: [
        { key: 'id', label: 'Subscriber ID' },
        { key: 'subscribed', label: 'Subscribed', format: 'boolean' },
        { key: 'subscribed_at', label: 'Subscribed At', format: 'datetime' },
        { key: 'unsubscribed_at', label: 'Unsubscribed At', format: 'datetime' },
      ] },
    ],
  },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

const suppressionFields: Fields = [
  { key: 'id', label: 'Suppression ID' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'type', label: 'Type', description: 'recipient, bounce, complaint or unsubscribe.' },
  { key: 'reason', label: 'Reason' },
  { key: 'keep_until', label: 'Keep Until', format: 'datetime' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

const templateFields: Fields = [
  { key: 'id', label: 'Template ID' },
  { key: 'name', label: 'Name' },
  { key: 'alias', label: 'Alias', description: 'Pass the alias as Template when sending to always use the published version.' },
  { key: 'subject', label: 'Subject' },
  { key: 'from', label: 'From' },
  { key: 'reply_to', label: 'Reply-To' },
  { key: 'editor', label: 'Editor' },
  { key: 'total_versions', label: 'Versions', format: 'number' },
  { key: 'published_at', label: 'Published At', format: 'datetime' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

function listOf({ items, extra = [] }: { items: Fields; extra?: Fields }): OutputSchema {
  return {
    fields: [
      { key: 'items', label: 'Items', listItems: items },
      { key: 'count', label: 'Count on This Page', format: 'number' },
      { key: 'page', label: 'Page', format: 'number' },
      { key: 'hasMore', label: 'Has More Pages', format: 'boolean', description: 'True when another page exists. Request it with Page + 1.' },
      { key: 'totalRecords', label: 'Total Records', format: 'number', description: 'Total matches across all pages, when Emailit reports it.' },
      ...extra,
    ],
  };
}

function webhookEventOf(objectFields: Fields): OutputSchema {
  return {
    fields: [
      { key: 'event_id', label: 'Event ID' },
      { key: 'type', label: 'Event Type' },
      { key: 'object', label: 'Object', children: objectFields },
      {
        key: 'data',
        label: 'Event Data',
        children: [{ key: 'object', label: 'Object', children: objectFields }],
      },
    ],
  };
}

const webhookEmailObjectFields: Fields = [
  { key: 'id', label: 'Email ID' },
  { key: 'object', label: 'Object' },
  { key: 'from', label: 'From' },
  { key: 'to', label: 'To' },
  { key: 'subject', label: 'Subject' },
  { key: 'status', label: 'Status' },
  { key: 'meta', label: 'Metadata', dynamicKey: true },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

const webhookComplaintEmailObjectFields: Fields = [
  ...webhookEmailObjectFields,
  { key: 'complaint_type', label: 'Complaint Type' },
  { key: 'complained_at', label: 'Complained At', format: 'datetime' },
];

const webhookContactRefFields: Fields = [
  { key: 'id', label: 'Contact ID' },
  { key: 'email', label: 'Email', format: 'email' },
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'custom_fields', label: 'Custom Fields', dynamicKey: true },
];

const webhookAudienceRefFields: Fields = [
  { key: 'id', label: 'Audience ID' },
  { key: 'name', label: 'Audience Name' },
];

const webhookFormSubmissionObjectFields: Fields = [
  { key: 'id', label: 'Submission ID' },
  { key: 'object', label: 'Object' },
  {
    key: 'form',
    label: 'Form',
    children: [
      { key: 'id', label: 'Form ID' },
      { key: 'name', label: 'Form Name' },
    ],
  },
  { key: 'variant', label: 'Variant' },
  { key: 'contact', label: 'Contact', children: webhookContactRefFields },
  { key: 'payload', label: 'Submission Payload', dynamicKey: true },
  { key: 'created_at', label: 'Submitted At', format: 'datetime' },
];

const webhookSubscriberObjectFields: Fields = [
  { key: 'id', label: 'Subscriber ID' },
  { key: 'object', label: 'Object' },
  { key: 'subscribed', label: 'Subscribed', format: 'boolean' },
  { key: 'subscribed_at', label: 'Subscribed At', format: 'datetime' },
  { key: 'unsubscribed_at', label: 'Unsubscribed At', format: 'datetime' },
  { key: 'audience', label: 'Audience', children: webhookAudienceRefFields },
  { key: 'contact', label: 'Contact', children: webhookContactRefFields },
  { key: 'previous', label: 'Previous Values', dynamicKey: true },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
];

const customApiCall: OutputSchema = {
  fields: [
    { key: 'status', label: 'Status Code', format: 'number' },
    { key: 'headers', label: 'Headers', dynamicKey: true },
    { key: 'body', label: 'Body' },
    {
      key: 'response',
      label: 'Error Response',
      description: 'Only when the request fails and Return Error as Output is on.',
      children: [
        { key: 'status', label: 'Error Status Code', format: 'number' },
        { key: 'body', label: 'Error Body' },
      ],
    },
    {
      key: 'request',
      label: 'Failed Request',
      description: 'Only when the request fails and Return Error as Output is on.',
      children: [{ key: 'body', label: 'Request Body' }],
    },
  ],
};

export const emailitSchemas = {
  sendEmailLegacy: {
    fields: [
      { key: 'status', label: 'HTTP Status', format: 'number' },
      { key: 'headers', label: 'Response Headers', dynamicKey: true },
      { key: 'body', label: 'Email', children: sentEmailFields },
    ],
  } satisfies OutputSchema,
  sentEmail: { fields: sentEmailFields } satisfies OutputSchema,
  email: {
    fields: [
      ...emailSummaryFields,
      { key: 'message_id', label: 'Message-ID Header' },
      { key: 'tracking', label: 'Tracking', children: trackingFields },
      { key: 'headers', label: 'Headers', dynamicKey: true },
      { key: 'body', label: 'Body', children: [
        { key: 'text', label: 'Text' },
        { key: 'html', label: 'HTML', format: 'html' },
      ] },
      {
        key: 'attachments',
        label: 'Attachments',
        labelKey: 'filename',
        listItems: [
          { key: 'filename', label: 'File Name' },
          { key: 'content_type', label: 'Content Type' },
          { key: 'size', label: 'Size', format: 'filesize' },
        ],
      },
    ],
  } satisfies OutputSchema,
  emailList: listOf({ items: emailSummaryFields }),
  rescheduled: {
    fields: [
      { key: 'id', label: 'Email ID' },
      { key: 'status', label: 'Status' },
      { key: 'scheduled_at', label: 'Scheduled At', format: 'datetime' },
      { key: 'updated_at', label: 'Updated At', format: 'datetime' },
      { key: 'message', label: 'Message' },
    ],
  } satisfies OutputSchema,
  canceled: {
    fields: [
      { key: 'id', label: 'Email ID' },
      { key: 'status', label: 'Status' },
      { key: 'in_flight', label: 'Delivery May Still Complete', format: 'boolean' },
      { key: 'alreadyCanceled', label: 'Already Canceled', format: 'boolean', description: 'True when the email was canceled before this step ran.' },
      { key: 'message', label: 'Message' },
    ],
  } satisfies OutputSchema,
  retried: {
    fields: [
      { key: 'id', label: 'New Email ID' },
      { key: 'original_id', label: 'Original Email ID' },
      { key: 'from', label: 'From' },
      { key: 'to', label: 'To' },
      { key: 'subject', label: 'Subject' },
      { key: 'status', label: 'Status' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'message', label: 'Message' },
    ],
  } satisfies OutputSchema,
  forwarded: {
    fields: [
      ...sentEmailFields,
      { key: 'original_id', label: 'Original Email ID' },
      { key: 'message', label: 'Message' },
    ],
  } satisfies OutputSchema,
  domainList: listOf({ items: domainSummaryFields }),
  domain: { fields: domainFields } satisfies OutputSchema,
  audienceList: listOf({ items: audienceFields }),
  subscriber: {
    fields: [...subscriberFields, { key: 'alreadySubscribed', label: 'Already Subscribed', format: 'boolean', description: 'True when the address was already an active subscriber; nothing changed.' }],
  } satisfies OutputSchema,
  subscriberUpdated: { fields: subscriberFields } satisfies OutputSchema,
  removed: {
    fields: [
      { key: 'id', label: 'ID' },
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'audience_id', label: 'Audience ID' },
      { key: 'contact_id', label: 'Contact ID' },
      { key: 'deleted', label: 'Deleted', format: 'boolean' },
      { key: 'alreadyRemoved', label: 'Already Removed', format: 'boolean', description: 'True when nothing matched, so there was nothing to remove.' },
    ],
  } satisfies OutputSchema,
  contactLookup: {
    fields: [
      { key: 'found', label: 'Found', format: 'boolean' },
      { key: 'contact', label: 'Contact', children: contactFields },
    ],
  } satisfies OutputSchema,
  contactUpsert: {
    fields: [
      ...contactFields,
      { key: 'created', label: 'Created', format: 'boolean', description: 'True when a new contact was created, false when an existing one was updated.' },
    ],
  } satisfies OutputSchema,
  suppression: {
    fields: [...suppressionFields, { key: 'alreadySuppressed', label: 'Already Suppressed', format: 'boolean', description: 'True when the address already had a suppression of this type.' }],
  } satisfies OutputSchema,
  verification: {
    fields: [
      { key: 'id', label: 'Verification ID' },
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'status', label: 'Status' },
      { key: 'result', label: 'Result', description: 'safe, invalid, disposable, disabled, inbox_full, role or unknown.' },
      { key: 'risk', label: 'Risk', description: 'low, medium or high.' },
      { key: 'score', label: 'Score', format: 'number' },
      { key: 'mode', label: 'Mode' },
      { key: 'did_you_mean', label: 'Did You Mean' },
      { key: 'address', label: 'Address Parts', children: [
        { key: 'mailbox', label: 'Mailbox' },
        { key: 'domain', label: 'Domain' },
        { key: 'suffix', label: 'Plus Suffix' },
        { key: 'root', label: 'Root Address', format: 'email' },
      ] },
      { key: 'mx_records', label: 'MX Records', labelKey: 'exchange', listItems: [
        { key: 'priority', label: 'Priority', format: 'number' },
        { key: 'exchange', label: 'Mail Server' },
      ] },
      { key: 'created_at', label: 'Checked At', format: 'datetime' },
      { key: 'checks', label: 'Checks', children: [
        { key: 'valid_syntax', label: 'Valid Syntax', format: 'boolean' },
        { key: 'disposable', label: 'Disposable', format: 'boolean' },
        { key: 'role_account', label: 'Role Account', format: 'boolean' },
        { key: 'free_email', label: 'Free Email', format: 'boolean' },
        { key: 'gibberish', label: 'Gibberish', format: 'boolean' },
        { key: 'has_mx_records', label: 'Has MX Records', format: 'boolean' },
        { key: 'domain_age', label: 'Domain Age (days)', format: 'number' },
        { key: 'smtp_connect', label: 'SMTP Connect', format: 'boolean' },
        { key: 'deliverable', label: 'Deliverable', format: 'boolean' },
        { key: 'disabled', label: 'Disabled', format: 'boolean' },
        { key: 'inbox_full', label: 'Inbox Full', format: 'boolean' },
        { key: 'catch_all', label: 'Catch-All', format: 'boolean' },
      ] },
    ],
  } satisfies OutputSchema,
  templateList: listOf({ items: templateFields }),
  template: {
    fields: [
      ...templateFields,
      { key: 'html', label: 'HTML', format: 'html' },
      { key: 'text', label: 'Plain Text' },
      { key: 'preview_url', label: 'Preview URL', format: 'url' },
    ],
  } satisfies OutputSchema,
  emailBody: {
    fields: [
      { key: 'text', label: 'Plain Text Body' },
      { key: 'html', label: 'HTML Body', format: 'html' },
    ],
  } satisfies OutputSchema,
  audience: {
    fields: [
      ...audienceFields,
      { key: 'token', label: 'Token' },
      { key: 'visibility', label: 'Visibility' },
      { key: 'double_opt_in', label: 'Double Opt-In', format: 'boolean' },
      { key: 'alreadyExists', label: 'Already Exists', format: 'boolean' },
    ],
  } satisfies OutputSchema,
  subscriberList: listOf({ items: subscriberFields }),
  contactList: listOf({ items: contactFields }),
  contactTags: {
    fields: [
      { key: 'id', label: 'Contact ID' },
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'tags', label: 'Tags' },
      { key: 'changed', label: 'Changed Tags' },
    ],
  } satisfies OutputSchema,
  contactScore: {
    fields: [
      { key: 'id', label: 'Contact ID' },
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'score', label: 'Score', format: 'number' },
      { key: 'previous_score', label: 'Previous Score', format: 'number' },
    ],
  } satisfies OutputSchema,
  suppressionList: listOf({ items: suppressionFields }),
  campaign: {
    fields: [
      { key: 'id', label: 'Campaign ID' },
      { key: 'name', label: 'Name' },
      { key: 'status', label: 'Status' },
      { key: 'subject', label: 'Subject' },
      { key: 'from_email', label: 'From Email', format: 'email' },
      { key: 'from_name', label: 'From Name' },
      { key: 'reply_to', label: 'Reply-To' },
      { key: 'preview_text', label: 'Preview Text' },
      { key: 'content_type', label: 'Content Type' },
      { key: 'scheduled_at', label: 'Scheduled At', format: 'datetime' },
      { key: 'sent_at', label: 'Sent At', format: 'datetime' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'updated_at', label: 'Updated At', format: 'datetime' },
    ],
  } satisfies OutputSchema,
  campaignList: listOf({
    items: [
      { key: 'id', label: 'Campaign ID' },
      { key: 'name', label: 'Name' },
      { key: 'status', label: 'Status' },
      { key: 'subject', label: 'Subject' },
      { key: 'scheduled_at', label: 'Scheduled At', format: 'datetime' },
      { key: 'sent_at', label: 'Sent At', format: 'datetime' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
    ],
  }),
  automationList: listOf({
    items: [
      { key: 'id', label: 'Automation ID' },
      { key: 'name', label: 'Name' },
      { key: 'status', label: 'Status' },
      { key: 'context', label: 'Context' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'updated_at', label: 'Updated At', format: 'datetime' },
    ],
  }),
  automationTriggered: {
    fields: [
      { key: 'automation_id', label: 'Automation ID' },
      { key: 'message', label: 'Message' },
    ],
  } satisfies OutputSchema,
  automationExited: {
    fields: [
      { key: 'automation_id', label: 'Automation ID' },
      { key: 'contact_id', label: 'Contact ID' },
      { key: 'canceled_runs', label: 'Canceled Runs' },
      { key: 'unsubscribed', label: 'Unsubscribed', format: 'boolean' },
    ],
  } satisfies OutputSchema,
  form: {
    fields: [
      { key: 'id', label: 'Form ID' },
      { key: 'name', label: 'Name' },
      { key: 'type', label: 'Type' },
      { key: 'status', label: 'Status' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'updated_at', label: 'Updated At', format: 'datetime' },
    ],
  } satisfies OutputSchema,
  formList: listOf({
    items: [
      { key: 'id', label: 'Form ID' },
      { key: 'name', label: 'Name' },
      { key: 'type', label: 'Type' },
      { key: 'status', label: 'Status' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
    ],
  }),
  segmentList: listOf({
    items: [
      { key: 'id', label: 'Segment ID' },
      { key: 'name', label: 'Name' },
      { key: 'contacts_count', label: 'Contacts Count', format: 'number' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'updated_at', label: 'Updated At', format: 'datetime' },
    ],
  }),
  verificationList: {
    fields: [
      { key: 'id', label: 'Verification List ID' },
      { key: 'name', label: 'Name' },
      { key: 'status', label: 'Status' },
      { key: 'email_count', label: 'Email Count', format: 'number' },
      { key: 'valid_emails_count', label: 'Valid Emails Count', format: 'number' },
      { key: 'invalid_emails_count', label: 'Invalid Emails Count', format: 'number' },
      { key: 'dispatched_jobs', label: 'Dispatched Jobs', format: 'number' },
      { key: 'stats', label: 'Stats', dynamicKey: true },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
    ],
  } satisfies OutputSchema,
  verificationListResults: listOf({
    items: [
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'status', label: 'Status' },
      { key: 'result', label: 'Result' },
      { key: 'risk', label: 'Risk' },
      { key: 'score', label: 'Score', format: 'number' },
      { key: 'did_you_mean', label: 'Did You Mean' },
    ],
  }),
  trackedEvent: {
    fields: [
      { key: 'id', label: 'Event ID' },
      { key: 'object', label: 'Object' },
      { key: 'type', label: 'Event Type' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'data', label: 'Event Data', dynamicKey: true },
    ],
  } satisfies OutputSchema,
  trackedEventBatch: {
    fields: [
      {
        key: 'events',
        label: 'Recorded Events',
        listItems: [
          { key: 'id', label: 'Event ID' },
          { key: 'object', label: 'Object' },
          { key: 'type', label: 'Event Type' },
          { key: 'created_at', label: 'Created At', format: 'datetime' },
        ],
      },
      { key: 'count', label: 'Count', format: 'number' },
    ],
  } satisfies OutputSchema,
  eventList: listOf({
    items: [
      { key: 'id', label: 'Event ID' },
      { key: 'type', label: 'Event Type' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'data', label: 'Event Data', dynamicKey: true },
    ],
  }),
  commerceRecord: {
    fields: [
      { key: 'id', label: 'ID' },
      { key: 'object', label: 'Object' },
      { key: 'status', label: 'Status' },
      { key: 'currency', label: 'Currency' },
      { key: 'total', label: 'Total', format: 'number' },
      { key: 'created_at', label: 'Created At', format: 'datetime' },
      { key: 'updated_at', label: 'Updated At', format: 'datetime' },
    ],
  } satisfies OutputSchema,
  emailWebhookEvent: webhookEventOf(webhookEmailObjectFields),
  emailComplaintWebhookEvent: webhookEventOf(webhookComplaintEmailObjectFields),
  formSubmittedWebhookEvent: webhookEventOf(webhookFormSubmissionObjectFields),
  subscriberWebhookEvent: webhookEventOf(webhookSubscriberObjectFields),
  genericWebhookEvent: {
    fields: [
      { key: 'event_id', label: 'Event ID' },
      { key: 'type', label: 'Event Type' },
      { key: 'object', label: 'Event Object', dynamicKey: true },
      { key: 'data', label: 'Event Data', dynamicKey: true },
    ],
  } satisfies OutputSchema,
  customApiCall,
};
