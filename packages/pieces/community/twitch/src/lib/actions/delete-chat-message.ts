import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { twitchCommon } from '../common';

export const deleteChatMessage = createAction({
  auth: twitchAuth,
  name: 'delete_chat_message',
  displayName: 'Delete Chat Message',
  description: 'Delete one message from a channel\'s chat.',
  classification: 'DESTRUCTIVE',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete a single chat message by message_id in a Twitch channel (default: the connected account). Requires moderator:manage:chat_messages; the connected account acts as the moderator and must have moderator rights. The message must be under 6 hours old and not from the broadcaster or a moderator. To remove all messages use Clear Chat. Returns success, broadcaster_id and message_id. A repeat call fails with 404 once the message is gone. This action is irreversible: confirm with the user before calling it.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'channel', display: 'section', label: 'Channel', icon: 'user', props: ['broadcaster_id'] },
    { key: 'message_to_delete', display: 'section', label: 'Message to delete', icon: 'trash', props: ['warning', 'message_id'] },
  ],
  props: {
    broadcaster_id: twitchCommon.props.broadcasterId({ access: 'moderator' }),
    warning: Property.MarkDown({
      value: 'A deleted message cannot be restored.',
      variant: MarkdownVariant.WARNING,
    }),
    message_id: Property.ShortText({
      displayName: 'Message ID',
      description: 'Sent in the last 6 hours, not by the streamer or a moderator.',
      placeholder: 'cc106a89-1814-919d-454c-f4f2f970aae7',
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'broadcaster_id', label: 'Broadcaster ID' },
      { key: 'message_id', label: 'Message ID' },
    ],
  },
  async run({ auth, propsValue }) {
    const messageId = twitchCommon.requiredText({ value: propsValue.message_id, label: 'Message ID' });
    const broadcasterId = await twitchCommon.resolveUserId({ auth, value: propsValue.broadcaster_id });
    const { id: moderatorId } = await twitchCommon.getTokenUser({ auth });
    await twitchCommon.request<unknown>({
      auth,
      method: HttpMethod.DELETE,
      path: '/moderation/chat',
      query: { broadcaster_id: broadcasterId, moderator_id: moderatorId, message_id: messageId },
    });
    return { success: true, broadcaster_id: broadcasterId, message_id: messageId };
  },
});
