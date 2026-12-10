import { HttpMethod } from '@activepieces/pieces-common';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { heartbeatAuth } from '../auth';
import { heartbeatApi } from '../common/client';
import { heartbeatProps } from '../common/props';
import { heartbeatOutputSchemas } from '../common/output-schemas';
import { heartbeatChannels } from '../common/channels';

export const createChannelAction = createAction({
  auth: heartbeatAuth,
  name: 'heartbeat_create_channel',
  classification: 'WRITE',
  displayName: 'Create Channel',
  description: 'Creates a posts or chat channel in a category.',
  audience: 'both',
  aiMetadata: {
    description: 'Creates a posts (threads) or chat channel in a channel category, public or private (private: only the invited emails and group IDs can see it), and returns its ID. Get the category ID from List Channel Categories. Not idempotent: each call creates another channel.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'channel', display: 'section', label: 'Channel', icon: 'inbox', props: ['name', 'channelCategoryId', 'channelType', 'description'] },
    { key: 'access', display: 'section', label: 'Access', icon: 'users', props: ['accessNote', 'visibility', 'invitedEmails', 'invitedGroupIds', 'isReadOnly'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name', required: true }),
    channelCategoryId: heartbeatProps.id({ displayName: 'Channel Category ID', description: 'Use List Channel Categories to find the ID.', required: true }),
    channelType: Property.StaticDropdown({
      displayName: 'Channel Type',
      required: true,
      defaultValue: 'POSTS',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Posts', value: 'POSTS', description: 'Threads', icon: 'text' },
          { label: 'Chat', value: 'CHAT', description: 'Live chat', icon: 'users' },
        ],
      },
    }),
    accessNote: Property.MarkDown({ value: 'Invited emails and groups apply to private channels only.', variant: MarkdownVariant.INFO }),
    visibility: Property.StaticDropdown({
      displayName: 'Visibility',
      description: 'Private channels are only visible to the invited members and groups.',
      required: true,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Public', value: 'public', description: 'Everyone', icon: 'users' },
          { label: 'Private', value: 'private', description: 'Invited only', icon: 'user' },
        ],
      },
    }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    invitedEmails: heartbeatProps.emails({ displayName: 'Invited Member Emails', description: 'Members who can see a private channel.', required: false }),
    invitedGroupIds: heartbeatProps.ids({ displayName: 'Invited Group IDs', description: 'Groups that can see a private channel. See List Groups.', required: false }),
    isReadOnly: Property.Checkbox({ displayName: 'Read Only', description: 'Only admins and moderators can post. Posts channels only.', required: false }),
  },
  outputSchema: heartbeatOutputSchemas.createdChannel,
  async run({ auth, propsValue }) {
    if (propsValue.visibility !== 'public' && propsValue.visibility !== 'private') {
      throw new Error('Visibility must be public or private.');
    }
    if (propsValue.channelType !== 'POSTS' && propsValue.channelType !== 'CHAT') {
      throw new Error('Channel Type must be POSTS or CHAT.');
    }
    if (propsValue.isReadOnly === true && propsValue.channelType === 'CHAT') {
      throw new Error('Read Only is not available for chat channels.');
    }
    const name = heartbeatApi.requiredText({ value: propsValue.name, label: 'Name' });
    const created = await heartbeatApi.request<unknown>({
      token: auth.secret_text,
      method: HttpMethod.PUT,
      path: '/channels',
      operation: 'create channel',
      body: {
        name,
        description: heartbeatApi.optionalText(propsValue.description),
        isPrivate: propsValue.visibility === 'private',
        channelCategoryID: heartbeatApi.uuid({ value: propsValue.channelCategoryId, label: 'Channel Category ID' }),
        channelType: propsValue.channelType,
        invitedUsers: heartbeatApi.listOrUndefined(heartbeatApi.emailList({ value: propsValue.invitedEmails, label: 'Invited Member Emails' })),
        invitedGroups: heartbeatApi.listOrUndefined(heartbeatApi.uuidList({ value: propsValue.invitedGroupIds, label: 'Invited Group IDs' })),
        isReadOnly: propsValue.isReadOnly ?? undefined,
      },
    });
    const channelId = heartbeatApi.isRecord(created) ? created['channelID'] : undefined;
    if (typeof channelId !== 'string') {
      throw new Error('Heartbeat created the channel but did not return its ID. Use List Channels to find it.');
    }
    const lookup = await heartbeatApi.afterWrite({
      what: 'the new channel',
      load: () => heartbeatChannels.findChannel({ token: auth.secret_text, channelId }),
    });
    return { ...(lookup.value ?? { id: channelId, name, type: propsValue.channelType }), lookupError: lookup.lookupError };
  },
});
