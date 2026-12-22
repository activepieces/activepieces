import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const editInboxMessage = createAction({
  auth: socialMediaStudioAuth,
  name: 'edit_inbox_message',
  classification: 'WRITE',
  displayName: 'Edit Message',
  description: 'Edits a sent reply on the platforms that allow it.',
  audience: 'both',
  aiMetadata: {
    description:
      'Change the text of a message or reply the account sent, where the platform allows it: DMs on Telegram, Discord, Slack and Mastodon; replies on Facebook, YouTube, Mastodon, Google Business Profile and WordPress. Refused while the workspace requires approval for MCP replies.',
    idempotent: true,
  },
  props: {
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      required: true,
      description:
        'Conversation id (id from "List Conversations" or "Search Messages")',
    }),
    messageId: Property.ShortText({
      displayName: 'Message ID',
      required: true,
      description:
        'The outgoing message to change (id from "Get Conversation Messages")',
    }),
    message: Property.LongText({
      displayName: 'Message',
      required: true,
      description: 'New text',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'edit_inbox_message',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
