import { createAction, Property } from '@activepieces/pieces-framework';
import { pulsepostAuth } from '../common/auth';
import { pulsepostApi } from '../common/client';
import { pulsepostProps } from '../common/props';

export const listPosts = createAction({
  auth: pulsepostAuth,
  name: 'list_posts',
  classification: 'SEARCH',
  displayName: 'List Posts',
  description:
    'List drafts, scheduled, published and failed posts in a date range',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns PulsePost posts whose publish date falls between Start Date and End Date, optionally filtered by channel and status. Use it to review the calendar or to find a post id for Delete Post. Idempotent, read-only.',
    idempotent: true,
  },
  props: {
    startDate: Property.DateTime({
      displayName: 'Start Date',
      description: 'Start of the date range (ISO 8601).',
      required: true,
    }),
    endDate: Property.DateTime({
      displayName: 'End Date',
      description: 'End of the date range (ISO 8601).',
      required: true,
    }),
    channel: pulsepostProps.channelFilter,
    state: pulsepostProps.stateFilter,
  },
  async run(context) {
    const { startDate, endDate, channel, state } = context.propsValue;
    const posts = await pulsepostApi.listPosts({
      connection: {
        apiKey: context.auth.props.api_key,
        baseUrl: context.auth.props.base_url,
      },
      startDate: new Date(startDate).toISOString(),
      endDate: new Date(endDate).toISOString(),
    });
    return posts.filter(
      (p) =>
        (!channel || p.channel_id === channel) && (!state || p.state === state),
    );
  },
});
