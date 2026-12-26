import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

export const listCampaignsAction = createAction({
  auth: emailitAuth,
  name: 'list_campaigns',
  displayName: 'List Campaigns',
  description: 'List broadcast email campaigns in your Emailit workspace.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of broadcast campaigns in your Emailit workspace via GET /v2/campaigns, optionally filtered by name search. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.campaignList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'limit', 'page'] },
  ],
  props: {
    search: Property.ShortText({ displayName: 'Search', description: 'Filter campaigns by name.', required: false }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/campaigns',
      query: { search: emailitValues.optionalText(propsValue.search), limit, page },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});

export const getCampaignAction = createAction({
  auth: emailitAuth,
  name: 'get_campaign',
  displayName: 'Get Campaign',
  description: 'Fetch full details and status for a single Emailit campaign.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Retrieves full metadata, status, schedule, and sender details for one Emailit broadcast campaign via GET /v2/campaigns/{id}. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.campaign,
  propertyGroups: [
    { key: 'campaign', display: 'section', label: 'Campaign', icon: 'inbox', props: ['campaign_id'] },
  ],
  props: {
    campaign_id: Property.ShortText({ displayName: 'Campaign ID', placeholder: 'cmp_2xGk7Lr3XcB8pQ1w', required: true }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.campaign_id, label: 'Campaign ID' });
    return emailitClient.request({ auth, method: HttpMethod.GET, path: `/campaigns/${segment}` });
  },
});

export const createCampaignAction = createAction({
  auth: emailitAuth,
  name: 'create_campaign',
  displayName: 'Create Campaign',
  description: 'Create a draft broadcast campaign in Emailit (then call Send Campaign to launch or schedule it).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a new draft broadcast campaign in Emailit via POST /v2/campaigns with name, subject, sender, HTML/text/MJML body, and optional schedule. Call Send Campaign to send it to an audience. Not idempotent: each call creates a new campaign. Needs a Full Access key.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.campaign,
  propertyGroups: [
    { key: 'details', display: 'section', label: 'Campaign Details', icon: 'inbox', props: ['name', 'subject', 'from_email', 'from_name', 'reply_to', 'preview_text'] },
    { key: 'content', display: 'section', label: 'Content & Delivery', icon: 'text', props: ['content_type', 'content', 'sending_domain_id', 'scheduled_at'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Campaign Name', placeholder: 'October Newsletter', required: true }),
    subject: Property.ShortText({ displayName: 'Subject', placeholder: 'What\'s new this month', required: false }),
    from_email: Property.ShortText({ displayName: 'From Email', placeholder: 'news@acme.com', required: false }),
    from_name: Property.ShortText({ displayName: 'From Name', placeholder: 'Acme Team', required: false }),
    reply_to: Property.ShortText({ displayName: 'Reply-To', placeholder: 'support@acme.com', required: false }),
    preview_text: Property.ShortText({ displayName: 'Preview Text', required: false }),
    content_type: Property.StaticDropdown<'html' | 'text' | 'mjml'>({
      displayName: 'Content Type',
      required: false,
      defaultValue: 'html',
      options: {
        disabled: false,
        options: [
          { label: 'HTML', value: 'html' },
          { label: 'Plain Text', value: 'text' },
          { label: 'MJML', value: 'mjml' },
        ],
      },
    }),
    content: Property.LongText({ displayName: 'Body Content', required: false }),
    sending_domain_id: Property.ShortText({ displayName: 'Sending Domain ID', placeholder: 'dom_...', required: false }),
    scheduled_at: Property.DateTime({ displayName: 'Scheduled At', description: 'Optional ISO 8601 time to schedule the campaign.', required: false }),
  },
  async run({ auth, propsValue }) {
    const body = emailitValues.compact({
      name: emailitValues.requiredText({ value: propsValue.name, label: 'Campaign Name' }),
      subject: emailitValues.singleLine({ value: propsValue.subject, label: 'Subject' }),
      from_email: emailitValues.singleLine({ value: propsValue.from_email, label: 'From Email' }),
      from_name: emailitValues.singleLine({ value: propsValue.from_name, label: 'From Name' }),
      reply_to: emailitValues.singleLine({ value: propsValue.reply_to, label: 'Reply-To' }),
      preview_text: emailitValues.singleLine({ value: propsValue.preview_text, label: 'Preview Text' }),
      content_type: propsValue.content_type,
      content: emailitValues.optionalText(propsValue.content),
      sending_domain_id: emailitValues.optionalText(propsValue.sending_domain_id),
      scheduled_at: emailitValues.dateTime(propsValue.scheduled_at),
    });
    return emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/campaigns',
      body,
      redactBody: true,
    });
  },
});

export const sendCampaignAction = createAction({
  auth: emailitAuth,
  name: 'send_campaign',
  displayName: 'Send or Schedule Campaign',
  description: 'Launch an Emailit draft campaign immediately or schedule it for a future time.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends or schedules an existing Emailit draft campaign via POST /v2/campaigns/{id}/send, optionally targeting an audience_id and scheduled_at timestamp. Triggers bulk email delivery, so not idempotent. Needs a Full Access key.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.campaign,
  propertyGroups: [
    { key: 'send', display: 'section', label: 'Send Campaign', icon: 'calendar', props: ['campaign_id', 'audience_id', 'scheduled_at'] },
  ],
  props: {
    campaign_id: Property.ShortText({ displayName: 'Campaign ID', placeholder: 'cmp_2xGk7Lr3XcB8pQ1w', required: true }),
    audience_id: Property.ShortText({ displayName: 'Audience ID', description: 'Optional audience ID (aud_...) to send to.', required: false }),
    scheduled_at: Property.DateTime({ displayName: 'Schedule For', description: 'Leave blank to send immediately.', required: false }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.campaign_id, label: 'Campaign ID' });
    const body = emailitValues.compact({
      audience_id: emailitValues.optionalText(propsValue.audience_id),
      scheduled_at: emailitValues.dateTime(propsValue.scheduled_at),
    });
    return emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/campaigns/${segment}/send`,
      body,
    });
  },
});

export const cancelCampaignAction = createAction({
  auth: emailitAuth,
  name: 'cancel_campaign',
  displayName: 'Cancel Campaign',
  description: 'Cancel a scheduled or queued Emailit campaign before delivery completes.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Cancels a scheduled or queued Emailit broadcast campaign via POST /v2/campaigns/{id}/cancel so remaining recipients are not emailed. Safe to retry on an already-canceled campaign when accepted by Emailit. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.campaign,
  propertyGroups: [
    { key: 'campaign', display: 'section', label: 'Campaign', icon: 'inbox', props: ['campaign_id'] },
  ],
  props: {
    campaign_id: Property.ShortText({ displayName: 'Campaign ID', placeholder: 'cmp_2xGk7Lr3XcB8pQ1w', required: true }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.campaign_id, label: 'Campaign ID' });
    return emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/campaigns/${segment}/cancel`,
    });
  },
});
