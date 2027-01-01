import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const deleteInboxMessage = createAction({
  auth: socialMediaStudioAuth,
  name: 'delete_inbox_message',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Message',
  description: 'Deletes a message or comment on the platform.',
  audience: 'both',
  aiMetadata: {
    description:
      "Delete a message or comment on the platform, where it allows it: the account's own on most platforms (on Google Business Profile, the business's reply to a review; a review itself cannot be deleted), and also other people's comments on Facebook, Instagram and WordPress (WordPress moves it to the site's trash) and messages in Telegram chats the bot administers and Discord server channels. Cannot be undone.",
    idempotent: false,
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
        'Message id (id of a message from "Get Conversation Messages")',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'delete_inbox_message',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
