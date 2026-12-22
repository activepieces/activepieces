import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const reactToMessage = createAction({
  auth: socialMediaStudioAuth,
  name: 'react_to_message',
  classification: 'WRITE',
  displayName: 'React to a Message',
  description: 'Adds or removes a reaction on a message.',
  audience: 'both',
  aiMetadata: {
    description:
      "Add or remove the account's emoji reaction on a message or comment, where the platform allows it: DMs on Facebook, Instagram, WhatsApp, Telegram, Discord, Slack, Bluesky and Mastodon; comments on Facebook, TikTok, Bluesky and Mastodon (not Google Business Profile reviews). The person sees it. Refused while the workspace requires approval for MCP replies.",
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
    emoji: Property.ShortText({
      displayName: 'Emoji',
      required: true,
      description: 'The emoji, such as 👍 or ❤️ (Instagram DMs take ❤️ only).',
    }),
    remove: Property.Checkbox({
      displayName: 'Remove',
      required: false,
      description: 'true removes the reaction (default false: add it).',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'react_to_message',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
