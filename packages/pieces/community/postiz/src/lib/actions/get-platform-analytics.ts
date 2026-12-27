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
    'Retrieve analytics (followers, impressions, engagement) for a connected channel',
  audience: 'both',
  aiMetadata: {
    description: 'Retrieves channel-level analytics (followers, impressions, engagement and their change) for a connected channel over a configurable lookback window in days. Use to report on overall account performance rather than a single post. Requires the channel integration id (resolve via List Channels). Some platforms have no channel analytics and return an empty list. Idempotent — a read-only lookup.',
    idempotent: true,
  },
  outputSchema: analyticsOutputSchema,
  props: {
    integration: postizCommon.integrationDropdown,
    days: Property.Number({
      displayName: 'Lookback Days',
      description: '7, 30 or 90, depending on the platform. Other values can come back empty.',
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
