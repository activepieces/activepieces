import { createAction, Property } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient } from '../common/client';
import { DATE_GROUPING_OPTIONS, FIELD_GROUPING_OPTIONS, PAGEVIEW_AGGREGATION_OPTIONS } from '../common/constants';
import { fathomSchemas } from '../common/schemas';

export const getPageviewStats = createAction({
  name: 'get_pageview_stats',
  displayName: 'Get Pageview Stats',
  description: 'Get pageview, visit and visitor numbers for a site over a date range.',
  audience: 'ai',
  classification: 'READ',
  aiMetadata: {
    description:
      'Get traffic numbers for one Fathom Analytics site between two dates (YYYY-MM-DD, in the site\'s timezone, both inclusive; a time zone suffix on a date is ignored, so convert to the site\'s local date first). Choose metrics (pageviews, visits, uniques, avg_duration in seconds, bounce_rate as 0–1), optionally break them down by one field (e.g. pathname, referrer_hostname, country_code) or by hour/day/month/year, and optionally limit to one page path. Returns an array of rows; numbers are strings. Without grouping, one row holds the totals. Get the site ID from List Sites. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.pageviewStats,
  props: {
    site_id: Property.ShortText({
      displayName: 'Site ID',
      description: 'The Fathom site ID (e.g. CDBUGS), from List Sites.',
      required: true,
    }),
    date_from: Property.ShortText({
      displayName: 'Date From',
      description: 'First day, YYYY-MM-DD, in the site\'s timezone.',
      required: true,
    }),
    date_to: Property.ShortText({
      displayName: 'Date To',
      description: 'Last day (inclusive), YYYY-MM-DD, in the site\'s timezone.',
      required: true,
    }),
    metrics: Property.StaticMultiSelectDropdown({
      displayName: 'Metrics',
      description: 'The numbers to return.',
      required: true,
      options: { options: PAGEVIEW_AGGREGATION_OPTIONS },
    }),
    group_by: Property.StaticDropdown({
      displayName: 'Group By Field',
      description: 'Optional: break the numbers down by this field.',
      required: false,
      options: { options: FIELD_GROUPING_OPTIONS },
    }),
    date_grouping: Property.StaticDropdown({
      displayName: 'Group By Date',
      description: 'Optional: one row per hour, day, month or year. Hour only works for ranges of 7 days or less.',
      required: false,
      options: { options: DATE_GROUPING_OPTIONS },
    }),
    pathname: Property.ShortText({
      displayName: 'Page Path',
      description: 'Optional: only count this page path, e.g. /pricing.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of rows (1–1000). Default 100.',
      required: false,
      defaultValue: 100,
    }),
  },
  async run({ auth, propsValue }) {
    const pathname = propsValue.pathname?.trim();
    return fathomClient.aggregate({
      token: auth.secret_text,
      entity: 'pageview',
      siteId: propsValue.site_id,
      aggregates: propsValue.metrics,
      fieldGrouping: propsValue.group_by,
      dateGrouping: propsValue.date_grouping,
      dateFrom: propsValue.date_from,
      dateTo: propsValue.date_to,
      sortBy: propsValue.date_grouping ? 'timestamp:asc' : undefined,
      limit: propsValue.limit ?? 100,
      filters: pathname ? [{ property: 'pathname', operator: 'is', value: pathname }] : undefined,
    });
  },
});
