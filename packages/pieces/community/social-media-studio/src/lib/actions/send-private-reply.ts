import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const sendPrivateReply = createAction({
  auth: socialMediaStudioAuth,
  name: 'send_private_reply',
  classification: 'WRITE',
  displayName: 'Send Private Reply',
  description:
    'Answers a public Facebook or Instagram comment with a direct message.',
  audience: 'both',
  aiMetadata: {
    description:
      "Facebook and Instagram: answer a comment with a direct message to the person who wrote it. Meta allows one private reply per comment, within 7 days of the comment. The comment's conversation stays as it is; the DM opens or joins a DM conversation. Refused while the workspace requires approval for MCP replies.",
    idempotent: false,
  },
  props: {
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      required: true,
      description: 'The comment conversation id',
    }),
    messageId: Property.ShortText({
      displayName: 'Message ID',
      required: true,
      description:
        'The comment\'s message id (an incoming message from "Get Conversation Messages")',
    }),
    message: Property.LongText({
      displayName: 'Message',
      required: true,
      description: 'The direct message text',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'send_private_reply',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
