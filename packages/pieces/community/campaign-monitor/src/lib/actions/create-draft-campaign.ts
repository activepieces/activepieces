import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';
import { campaignMonitorAuth } from '../auth';
import { clientId, listIds, segmentIds } from '../common/props';
import { createDraftCampaignOutputSchema } from '../output-schemas';

export const createDraftCampaignAction = createAction({
  auth: campaignMonitorAuth,
  name: 'create_draft_campaign',
  classification: 'WRITE',
  displayName: 'Create Draft Campaign',
  description: 'Creates a draft campaign from hosted HTML content.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a draft email campaign for a Campaign Monitor client, importing its HTML (and optional text) content from public URLs, addressed to the given lists and/or segments, and returns the new campaign ID. The draft is not sent: use Send Campaign afterwards. At least one list or segment is required. Not idempotent: every call creates another draft.',
    idempotent: false,
  },
  outputSchema: createDraftCampaignOutputSchema,
  propertyGroups: [
    {
      key: 'campaign',
      display: 'section',
      label: 'Campaign',
      icon: 'text',
      props: ['clientId', 'name', 'subject'],
    },
    {
      key: 'sender',
      display: 'section',
      label: 'Sender',
      icon: 'user',
      props: ['fromName', 'fromEmail', 'replyTo'],
    },
    {
      key: 'content',
      display: 'section',
      label: 'Content',
      icon: 'code',
      props: ['htmlUrl', 'textUrl'],
    },
    {
      key: 'recipients',
      display: 'section',
      label: 'Recipients',
      icon: 'users',
      props: ['recipientsNote', 'listIds', 'segmentIds'],
    },
  ],
  props: {
    clientId: clientId,
    name: Property.ShortText({
      displayName: 'Campaign Name',
      description: 'Only you see this. Must be unique for this client.',
      required: true,
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      required: true,
    }),
    fromName: Property.ShortText({
      displayName: 'From Name',
      placeholder: 'Acme',
      required: true,
    }),
    fromEmail: Property.ShortText({
      displayName: 'From Email',
      description: 'Sender address; must be verified in Campaign Monitor.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    replyTo: Property.ShortText({
      displayName: 'Reply-To Email',
      placeholder: 'jane@example.com',
      required: true,
    }),
    htmlUrl: Property.ShortText({
      displayName: 'HTML Content URL',
      description:
        "Public link to the email's HTML. It must contain an unsubscribe link.",
      placeholder: 'https://example.com/newsletter.html',
      required: true,
    }),
    textUrl: Property.ShortText({
      displayName: 'Text Content URL',
      description:
        'Public link to a plain-text version. Empty: made from the HTML.',
      placeholder: 'https://example.com/newsletter.txt',
      required: false,
    }),
    recipientsNote: Property.MarkDown({
      value: 'Choose at least one list or segment.',
      variant: MarkdownVariant.INFO,
    }),
    listIds: listIds,
    segmentIds: segmentIds,
  },
  async run({ propsValue, auth }) {
    const lists = propsValue.listIds ?? [];
    const segments = propsValue.segmentIds ?? [];
    if (lists.length === 0 && segments.length === 0) {
      throw new Error('Select at least one list or segment.');
    }
    const textUrl = propsValue.textUrl?.trim();
    const response = await makeRequest<string>({
      auth: { apiKey: auth.secret_text },
      method: HttpMethod.POST,
      path: `/campaigns/${propsValue.clientId}.json`,
      body: {
        Name: propsValue.name,
        Subject: propsValue.subject,
        FromName: propsValue.fromName,
        FromEmail: propsValue.fromEmail.trim(),
        ReplyTo: propsValue.replyTo.trim(),
        HtmlUrl: propsValue.htmlUrl.trim(),
        TextUrl: textUrl ? textUrl : undefined,
        ListIDs: lists,
        SegmentIDs: segments,
      },
    });
    return {
      campaignId: String(response.body),
      name: propsValue.name,
    };
  },
});
