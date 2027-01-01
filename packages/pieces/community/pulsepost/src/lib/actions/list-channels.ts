import { createAction } from '@activepieces/pieces-framework';
import { pulsepostAuth } from '../common/auth';
import { pulsepostApi } from '../common/client';

export const listChannels = createAction({
  auth: pulsepostAuth,
  name: 'list_channels',
  classification: 'SEARCH',
  displayName: 'List Channels',
  description: 'List the social channels connected in your PulsePost workspace',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists every social channel connected to the PulsePost workspace with its id, name and network. Use it to find the channel ids required by Create Post. Idempotent, read-only.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return pulsepostApi.listChannels({
      apiKey: context.auth.props.api_key,
      baseUrl: context.auth.props.base_url,
    });
  },
});
