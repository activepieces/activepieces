import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { twitchCommon } from '../common';

export const clearChat = createAction({
  auth: twitchAuth,
  name: 'clear_chat',
  displayName: 'Clear Chat',
  description: 'Remove all messages from a channel\'s chat.',
  classification: 'DESTRUCTIVE',
  audience: 'both',
  aiMetadata: {
    description:
      'Remove every message from a Twitch channel\'s chat (default: the connected account) for all viewers. Requires moderator:manage:chat_messages; the connected account acts as the moderator and must have moderator rights. To delete one message use Delete Chat Message. Cannot be undone. Returns success and broadcaster_id. This action is irreversible: confirm with the user before calling it.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'channel', display: 'section', label: 'Channel', icon: 'user', props: ['warning', 'broadcaster_id'] },
  ],
  props: {
    warning: Property.MarkDown({
      value: 'This removes every message in the channel\'s chat and cannot be undone.',
      variant: MarkdownVariant.WARNING,
    }),
    broadcaster_id: twitchCommon.props.broadcasterId({ access: 'moderator' }),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'broadcaster_id', label: 'Broadcaster ID' },
    ],
  },
  async run({ auth, propsValue }) {
    const broadcasterId = await twitchCommon.resolveUserId({ auth, value: propsValue.broadcaster_id });
    const { id: moderatorId } = await twitchCommon.getTokenUser({ auth });
    await twitchCommon.request<unknown>({
      auth,
      method: HttpMethod.DELETE,
      path: '/moderation/chat',
      query: { broadcaster_id: broadcasterId, moderator_id: moderatorId },
    });
    return { success: true, broadcaster_id: broadcasterId };
  },
});
