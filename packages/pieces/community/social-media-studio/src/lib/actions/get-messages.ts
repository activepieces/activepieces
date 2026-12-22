import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getMessages = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_messages',
  classification: 'READ',
  displayName: 'Get Conversation Messages',
  description:
    'Returns the messages or comments of a conversation, newest first.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read a conversation: who it is with, the post a comment is on, whether a reply can be sent now, and its messages oldest first (the newest ones by default). When hasMore is true, pass nextBefore as before to read older messages.',
    idempotent: true,
  },
  props: {
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      required: true,
      description:
        'Conversation id (id from "List Conversations" or "Search Messages")',
    }),
    limit: Property.Number({
      displayName: 'Limit',
      required: false,
      description: 'Messages to return (default 30)',
    }),
    before: Property.ShortText({
      displayName: 'Before',
      required: false,
      description:
        'nextBefore of the previous answer: the messages older than that one',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_messages',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
