import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { HelixPage, twitchCommon } from '../common';

export const updateShieldMode = createAction({
  auth: twitchAuth,
  name: 'update_shield_mode',
  displayName: 'Update Shield Mode',
  description: 'Turn Shield Mode on or off in a channel.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Turn Shield Mode (Twitch\'s anti-harassment lockdown) on or off in a channel (default: the connected account). Requires moderator:manage:shield_mode; the connected account acts as the moderator and must have moderator rights. active is "yes" (on) or "no" (off). Returns is_active, moderator_id, moderator_login, moderator_name and last_activated_at. Repeating with the same value changes nothing.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'channel', display: 'section', label: 'Channel', icon: 'user', props: ['broadcaster_id'] },
    { key: 'shield_mode', display: 'section', label: 'Shield Mode', icon: 'sliders', props: ['active'] },
  ],
  props: {
    broadcaster_id: twitchCommon.props.broadcasterId({ access: 'moderator' }),
    active: Property.StaticDropdown({
      displayName: 'Status',
      description: 'On applies the Shield Mode settings you saved on Twitch.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'On', value: 'yes', description: 'Restrict chat', icon: 'filter' },
          { label: 'Off', value: 'no', description: 'Normal chat', icon: 'text' },
        ],
      },
    }),
  },
  outputSchema: {
    fields: [
      { key: 'is_active', label: 'Is Active', format: 'boolean' },
      { key: 'moderator_id', label: 'Last Moderator ID' },
      { key: 'moderator_login', label: 'Last Moderator Login' },
      { key: 'moderator_name', label: 'Last Moderator Name' },
      { key: 'last_activated_at', label: 'Last Activated At (empty if never activated)' },
    ],
  },
  async run({ auth, propsValue }) {
    const isActive = twitchCommon.triState(propsValue.active);
    if (isActive === undefined) {
      throw new Error('Choose whether Shield Mode should be on or off.');
    }
    const broadcasterId = await twitchCommon.resolveUserId({ auth, value: propsValue.broadcaster_id });
    const { id: moderatorId } = await twitchCommon.getTokenUser({ auth });
    const response = await twitchCommon.request<HelixPage<Record<string, unknown>>>({
      auth,
      method: HttpMethod.PUT,
      path: '/moderation/shield_mode',
      query: { broadcaster_id: broadcasterId, moderator_id: moderatorId },
      body: { is_active: isActive },
    });
    return twitchCommon.firstItem({ page: response.body, label: 'Shield Mode status' });
  },
});
