import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const hideInboxMessage = createAction({
  auth: socialMediaStudioAuth,
  name: 'hide_inbox_message',
  classification: 'WRITE',
  displayName: 'Hide or Unhide a Comment',
  description: 'Hides or unhides a comment on the platform.',
  audience: 'both',
  aiMetadata: {
    description:
      'Hide a comment from the public, or show it again, where the platform allows it: Facebook, Instagram, X replies under your own posts, YouTube (held for review), TikTok, Bluesky and WordPress (held). Google Business Profile reviews cannot be hidden. The person who wrote it is not told.',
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
      description: 'The comment (id from "Get Conversation Messages")',
    }),
    hidden: Property.Checkbox({
      displayName: 'Hidden',
      required: false,
      description: 'true to hide (default), false to show it again',
    }),
    banAuthor: Property.Checkbox({
      displayName: 'Ban Author',
      required: false,
      description: 'YouTube only: also ban the author from the channel',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'hide_inbox_message',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
