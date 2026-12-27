import { createAction } from '@activepieces/pieces-framework';
import { postizAuth } from '../common/auth';
import { listIntegrations as fetchIntegrations } from '../common';

export const listIntegrations = createAction({
  auth: postizAuth,
  name: 'list_integrations',
  classification: 'SEARCH',
  displayName: 'List Channels',
  description: 'List all connected social media channels in your organization',
  audience: 'both',
  aiMetadata: {
    description: 'Lists every social media channel connected to the organization, returning each channel id, name, and provider. Use to discover which channels are available and to resolve the integration id required by the create actions, Get Channel Settings, Find Available Slot, and Get Platform Analytics. Idempotent — a read-only lookup.',
    idempotent: true,
  },
  outputSchema: {
    itemLabel: '{name} ({provider})',
    fields: [
      {
        key: 'channels',
        label: 'Channels',
        value: '',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Channel ID' },
          { key: 'name', label: 'Name' },
          { key: 'provider', label: 'Provider' },
          { key: 'picture', label: 'Picture', format: 'image' },
          { key: 'disabled', label: 'Disabled', format: 'boolean' },
          { key: 'profile', label: 'Profile' },
          { key: 'customer_id', label: 'Customer ID' },
          { key: 'customer_name', label: 'Customer Name' },
        ],
      },
    ],
  },
  props: {},
  async run(context) {
    const integrations = await fetchIntegrations({ auth: context.auth });
    return integrations.map((integration) => ({
      id: integration.id,
      name: integration.name,
      provider: integration.identifier,
      picture: integration.picture ?? null,
      disabled: integration.disabled ?? null,
      profile: integration.profile ?? null,
      customer_id: integration.customer?.id ?? null,
      customer_name: integration.customer?.name ?? null,
    }));
  },
});
