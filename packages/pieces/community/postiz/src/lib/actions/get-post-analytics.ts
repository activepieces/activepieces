import { createAction, Property } from '@activepieces/pieces-framework';
import { postizAuth } from '../common/auth';
import { requireText } from '../common';
import { analyticsOutputSchema, fetchAnalytics } from '../common/analytics';

export const getPostAnalytics = createAction({
  auth: postizAuth,
  name: 'get_post_analytics',
  classification: 'READ',
  displayName: 'Get Post Analytics',
  description:
    'Retrieve analytics (likes, comments, shares, impressions) for a specific published post',
  audience: 'both',
  aiMetadata: {
    description: 'Retrieves engagement analytics (likes, comments, shares, impressions and their change) for a single published post over a configurable lookback window in days. Use to measure how one specific post performed. Requires the post ID (from List Posts or the New Published Post trigger). An empty list means the post is unknown or not published, the platform has no post analytics, or there is no data yet. Idempotent — a read-only lookup.',
    idempotent: true,
  },
  outputSchema: analyticsOutputSchema,
  props: {
    postId: Property.ShortText({
      displayName: 'Post ID',
      description: 'ID of the post, from List Posts or New Published Post.',
      required: true,
    }),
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
      segments: ['post', requireText({ value: context.propsValue.postId, label: 'Post ID' })],
      days: context.propsValue.days,
    });
  },
});
