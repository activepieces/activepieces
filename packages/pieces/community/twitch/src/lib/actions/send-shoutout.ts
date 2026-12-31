import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { twitchCommon } from '../common';

export const sendShoutout = createAction({
  auth: twitchAuth,
  name: 'send_shoutout',
  displayName: 'Send Shoutout',
  description: 'Give another channel a shoutout in chat.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a Twitch shoutout for to_broadcaster_id in a channel\'s chat (default channel: the connected account). Requires moderator:manage:shoutouts; the connected account acts as the moderator and must have moderator rights. The channel must be live and the target live with viewers. Limits: one shoutout every 2 minutes, and the same target once per 60 minutes (429 otherwise). Returns success, from_broadcaster_id and to_broadcaster_id. Not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'channel', display: 'section', label: 'Channel', icon: 'user', props: ['info', 'broadcaster_id'] },
    { key: 'channel_to_shout_out', display: 'section', label: 'Channel to shout out', icon: 'send', props: ['to_broadcaster_id'] },
  ],
  props: {
    info: Property.MarkDown({
      value: 'The sending channel must be live. One shoutout every 2 minutes, and one an hour per target.',
      variant: MarkdownVariant.INFO,
    }),
    broadcaster_id: twitchCommon.props.broadcasterId({ access: 'moderator' }),
    to_broadcaster_id: twitchCommon.props.userId({ displayName: 'Channel ID to Shout Out', description: 'Numeric ID, from Get Users.' }),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'from_broadcaster_id', label: 'From Broadcaster ID' },
      { key: 'to_broadcaster_id', label: 'To Broadcaster ID' },
    ],
  },
  async run({ auth, propsValue }) {
    const toBroadcasterId = twitchCommon.requiredText({ value: propsValue.to_broadcaster_id, label: 'Channel ID to Shout Out' });
    const broadcasterId = await twitchCommon.resolveUserId({ auth, value: propsValue.broadcaster_id });
    const { id: moderatorId } = await twitchCommon.getTokenUser({ auth });
    await twitchCommon.request<unknown>({
      auth,
      method: HttpMethod.POST,
      path: '/chat/shoutouts',
      query: { from_broadcaster_id: broadcasterId, to_broadcaster_id: toBroadcasterId, moderator_id: moderatorId },
    });
    return { success: true, from_broadcaster_id: broadcasterId, to_broadcaster_id: toBroadcasterId };
  },
});
