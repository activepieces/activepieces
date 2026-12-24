import { createAction } from '@activepieces/pieces-framework';
import { slackAuth } from '../auth';
import { singleSelectChannelInfo, slackChannel, onlyBotChannels, messageTs } from '../common/props';
import { deleteMessage } from '../common/delete-message';

export const deleteMessageAction = createAction({
  name: 'delete-message',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Message',
  description: 'Deletes a message. Needs a user token.',
  audience: 'human',
  aiMetadata: {
    description:
      'Permanently delete one Slack message from a channel, identified by its timestamp (ts) and channel. Pick this to remove a previously posted message; to instead edit its content use Update Message. Not idempotent in effect though re-deleting an already-gone message errors, and deletion requires a user token with rights to remove that message.',
    idempotent: false,
  },
  auth: slackAuth,
  propertyGroups: [
    {
      key: 'channel_picker',
      display: 'section',
      label: 'Channel',
      icon: 'markdown',
      props: ['info', 'onlyBotChannels', 'channel'],
    },
    {
      key: 'message',
      display: 'section',
      label: 'Message',
      icon: 'text',
      props: ['ts'],
    },
  ],
  props: {
    info: singleSelectChannelInfo,
    onlyBotChannels,
    channel: slackChannel(true),
    ts: messageTs,
  },
  async run({ auth, propsValue }) {
    return deleteMessage({
      auth,
      channel: propsValue.channel,
      ts: propsValue.ts,
    });
  },
});
