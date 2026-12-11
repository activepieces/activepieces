import { Property } from '@activepieces/pieces-framework';
import { pulsepostAuth } from './auth';
import { pulsepostApi } from './client';

export const pulsepostProps = {
  channels: Property.MultiSelectDropdown({
    displayName: 'Channels',
    description: 'The connected channels to post to.',
    refreshers: ['auth'],
    required: true,
    auth: pulsepostAuth,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your PulsePost account first',
        };
      }
      const channels = await pulsepostApi.listChannels({
        apiKey: auth.props.api_key,
        baseUrl: auth.props.base_url,
      });
      return {
        disabled: false,
        options: channels.map((c) => ({
          label: `${c.name} (${c.provider})`,
          value: c.id,
        })),
      };
    },
  }),
  channelFilter: Property.Dropdown({
    displayName: 'Channel',
    description:
      'Only include posts on this channel. Leave empty for all channels.',
    refreshers: ['auth'],
    required: false,
    auth: pulsepostAuth,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your PulsePost account first',
        };
      }
      const channels = await pulsepostApi.listChannels({
        apiKey: auth.props.api_key,
        baseUrl: auth.props.base_url,
      });
      return {
        disabled: false,
        options: channels.map((c) => ({
          label: `${c.name} (${c.provider})`,
          value: c.id,
        })),
      };
    },
  }),
  stateFilter: Property.StaticDropdown({
    displayName: 'Status',
    description:
      'Only include posts in this status. Leave empty for any status.',
    required: false,
    options: {
      options: [
        { label: 'Draft', value: 'DRAFT' },
        { label: 'Scheduled', value: 'QUEUE' },
        { label: 'Published', value: 'PUBLISHED' },
        { label: 'Failed', value: 'ERROR' },
      ],
    },
  }),
};
