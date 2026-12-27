import { createAction, Property } from '@activepieces/pieces-framework';
import { postizAuth } from '../common/auth';
import { postizCommon, requireText } from '../common';
import { analyticsOutputSchema, fetchAnalytics } from '../common/analytics';

export const getPlatformAnalytics = createAction({
  auth: postizAuth,
  name: 'get_platform_analytics',
  classification: 'READ',
  displayName: 'Get Platform Analytics',
  description:
    'Retrieve analytics (followers, impressions, engagement) for a connected channel, on platforms that offer them',
  audience: 'both',
  aiMetadata: {
    description: 'Retrieves channel-level analytics (followers, impressions, engagement and their change) for a connected channel over a configurable lookback window in days. Use to report on overall account performance rather than a single post. Requires the channel integration id (resolve via List Channels). An empty list means the platform has no channel analytics, the range is longer than the platform allows (try 30 or 7 days), the channel must be reconnected in Postiz, or there is no data yet. Idempotent — a read-only lookup.',
    idempotent: true,
  },
  outputSchema: analyticsOutputSchema,
  props: {
    integration: postizCommon.integrationDropdown,
    days: Property.Number({
      displayName: 'Lookback Days',
      description: '7, 30 or 90, depending on the platform. A longer range than the platform allows can come back empty.',
      required: true,
      defaultValue: 30,
    }),
  },
  async run(context) {
    return fetchAnalytics({
      auth: context.auth,
      segments: [requireText({ value: context.propsValue.integration, label: 'Channel' })],
      days: context.propsValue.days,
    });
  },
});
