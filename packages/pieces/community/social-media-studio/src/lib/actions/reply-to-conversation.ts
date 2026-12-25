import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const replyToConversation = createAction({
  auth: socialMediaStudioAuth,
  name: 'reply_to_conversation',
  classification: 'WRITE',
  displayName: 'Reply to a Conversation',
  description: 'Sends a reply in a conversation or below a comment.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a reply in a conversation: a direct message, or a public reply under the comment. A Google Business Profile review takes one reply from the business: once it has one, change it with "Edit Message". A reply over the platform limit, or on a platform whose comments are paused, is refused before anything is sent.',
    idempotent: false,
  },
  props: {
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      required: true,
      description:
        'Conversation id (id from "List Conversations" or "Search Messages")',
    }),
    message: Property.LongText({
      displayName: 'Message',
      required: true,
      description: 'Reply text',
    }),
    replyToMessageId: Property.ShortText({
      displayName: 'Reply to Message ID',
      required: false,
      description:
        'Comments and mentions: the message (id from "Get Conversation Messages") to answer. Default: the person\'s newest comment.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'reply_to_conversation',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
