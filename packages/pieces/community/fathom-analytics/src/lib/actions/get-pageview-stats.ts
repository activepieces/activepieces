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
      'Get traffic numbers for one Fathom Analytics site between two dates (YYYY-MM-DD, in the site\'s timezone, both inclusive; a timestamp with a zone such as Z is converted to the site\'s timezone). Choose metrics (pageviews, visits, uniques, avg_duration in seconds, bounce_rate as 0–1), optionally break them down by one field (e.g. pathname, referrer_hostname, country_code) or by hour/day/month/year, and optionally limit to one page path. Returns an array of rows; numbers are strings. Without grouping, one row holds the totals. Get the site ID from List Sites. Read-only and safe to repeat.',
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
      description: 'Maximum number of rows (1–1000). Leave empty to get every row; the step then fails instead of cutting rows when there are more than 1000.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const pathname = propsValue.pathname?.trim();
    const limit = propsValue.limit ?? undefined;
    const rows = await fathomClient.aggregate({
      token: auth.secret_text,
      entity: 'pageview',
      siteId: propsValue.site_id,
      aggregates: propsValue.metrics,
      fieldGrouping: propsValue.group_by,
      dateGrouping: propsValue.date_grouping,
      dateFrom: propsValue.date_from,
      dateTo: propsValue.date_to,
      sortBy: propsValue.date_grouping ? 'timestamp:asc' : undefined,
      limit: limit ?? PAGEVIEW_ROW_LIMIT,
      filters: pathname ? [{ property: 'pathname', operator: 'is', value: pathname }] : undefined,
    });
    if (limit === undefined && rows.length >= PAGEVIEW_ROW_LIMIT && !(await reachesRangeEnd({ rows, token: auth.secret_text, propsValue }))) {
      throw new Error(
        `Fathom returned the maximum of ${PAGEVIEW_ROW_LIMIT} rows, so some rows may be missing. Use a shorter date range, a coarser Group By Date, or set Limit to accept the first rows only.`,
      );
    }
    return rows;
  },
});

async function reachesRangeEnd({ rows, token, propsValue }: { rows: unknown[]; token: string; propsValue: PageviewStatsProps }): Promise<boolean> {
  const lastDate = dateOf(rows[rows.length - 1]);
  if (lastDate === undefined || !propsValue.date_grouping || propsValue.group_by) {
    return false;
  }
  const newest = await fathomClient.aggregate({
    token,
    entity: 'pageview',
    siteId: propsValue.site_id,
    aggregates: propsValue.metrics,
    dateGrouping: propsValue.date_grouping,
    dateFrom: propsValue.date_from,
    dateTo: propsValue.date_to,
    sortBy: 'timestamp:desc',
    limit: 1,
    filters: propsValue.pathname?.trim() ? [{ property: 'pathname', operator: 'is', value: propsValue.pathname.trim() }] : undefined,
  });
  return dateOf(newest[0]) === lastDate;
}

function dateOf(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null || !('date' in row)) {
    return undefined;
  }
  const value = row.date;
  return typeof value === 'string' && value !== '' ? value : undefined;
}

const PAGEVIEW_ROW_LIMIT = 1000;

type PageviewStatsProps = {
  site_id: string;
  metrics: string[];
  group_by?: string;
  date_grouping?: string;
  date_from?: string;
  date_to?: string;
  pathname?: string;
};
