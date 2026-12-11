import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { senderAuth } from '../auth';
import { senderApi } from '../common/api';
import { senderProps } from '../common/props';
import { senderCampaignWriteOutputSchema } from '../output-schemas';

export const createCampaignAction = createAction({
  auth: senderAuth,
  name: 'create_campaign',
  outputSchema: senderCampaignWriteOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Campaign',
  description: 'Creates a draft campaign in Sender',
  audience: 'human',
  aiMetadata: { description: 'Creates a new draft email campaign in a Sender account targeting one or more subscriber groups, with subject, sender name, reply-to, and content type. Use to set up a campaign for later sending (it is not sent here). Not idempotent: each call creates a separate draft, so repeating produces duplicates. Content type must be one of "editor", "html", or "text".', idempotent: false },
  props: {
    info: Property.MarkDown({
      value: 'Creates a draft. Use Send Campaign to send it.',
      variant: MarkdownVariant.INFO,
    }),
    title: Property.ShortText({
      displayName: 'Campaign Name',
      description: 'Only you see this name in Sender.',
      placeholder: 'Spring sale',
      required: false,
    }),
    subject: Property.ShortText({
      displayName: 'Email Subject',
      placeholder: 'Our spring sale starts today',
      required: true,
    }),
    from: Property.ShortText({
      displayName: 'From Name',
      description: 'The name recipients see.',
      placeholder: 'Acme Team',
      width: 'half',
      required: true,
    }),
    reply_to: Property.ShortText({
      displayName: 'Reply To',
      placeholder: 'hello@acme.com',
      width: 'half',
      required: true,
    }),
    content_type: Property.LongText({
      displayName: 'Content Type',
      description: 'Type editor, html or text.',
      placeholder: 'html',
      required: true,
    }),
    groups: senderProps.groupIds({ required: false, description: 'Groups that receive the campaign.' }),
  },
  propertyGroups: [
    { key: 'campaign', display: 'section', label: 'Campaign', icon: 'send', props: ['info', 'title', 'subject', 'from', 'reply_to'] },
    { key: 'content', display: 'section', label: 'Content and Audience', icon: 'users', props: ['content_type', 'groups'] },
  ],
  async run(context) {
    return await senderApi.createCampaign({
      auth: context.auth,
      title: context.propsValue.title,
      subject: context.propsValue.subject,
      from: context.propsValue.from,
      replyTo: context.propsValue.reply_to,
      contentType: context.propsValue.content_type,
      groups: context.propsValue.groups,
    });
  },
});
