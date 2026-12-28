import { createAction, Property } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient } from '../common/client';
import { DATE_GROUPING_OPTIONS, EVENT_AGGREGATION_OPTIONS } from '../common/constants';
import { fathomSchemas } from '../common/schemas';

export const getEventStats = createAction({
  name: 'get_event_stats',
  displayName: 'Get Event Stats',
  description: 'Get conversion numbers for one custom event over a date range.',
  audience: 'ai',
  classification: 'READ',
  aiMetadata: {
    description:
      'Get conversion numbers for one custom event on a Fathom Analytics site between two dates (YYYY-MM-DD, in the site\'s timezone, both inclusive; a timestamp with a zone such as Z is converted to the site\'s timezone). Metrics: conversions, unique_conversions and value (total in cents). Optionally one row per hour/day/month/year. The event is identified by its exact name; get names from List Events and the site ID from List Sites. Returns an array of rows; numbers are strings. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.eventStats,
  props: {
    site_id: Property.ShortText({
      displayName: 'Site ID',
      description: 'The Fathom site ID (e.g. CDBUGS), from List Sites.',
      required: true,
    }),
    event_name: Property.ShortText({
      displayName: 'Event Name',
      description: 'The exact event name, from List Events.',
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
      options: { options: EVENT_AGGREGATION_OPTIONS },
    }),
    date_grouping: Property.StaticDropdown({
      displayName: 'Group By Date',
      description: 'Optional: one row per hour, day, month or year. Hour only works for ranges of 7 days or less.',
      required: false,
      options: { options: DATE_GROUPING_OPTIONS },
    }),
  },
  async run({ auth, propsValue }) {
    const rows = await fathomClient.aggregate({
      token: auth.secret_text,
      entity: 'event',
      siteId: propsValue.site_id,
      eventName: propsValue.event_name,
      aggregates: propsValue.metrics,
      dateGrouping: propsValue.date_grouping,
      dateFrom: propsValue.date_from,
      dateTo: propsValue.date_to,
      sortBy: propsValue.date_grouping ? 'timestamp:asc' : undefined,
      limit: EVENT_STATS_ROW_LIMIT,
    });
    if (rows.length >= EVENT_STATS_ROW_LIMIT && !(await reachesRangeEnd({ rows, token: auth.secret_text, propsValue }))) {
      throw new Error(
        `Fathom returned the maximum of ${EVENT_STATS_ROW_LIMIT} rows, so later dates may be missing. Use a shorter date range or a coarser Group By Date.`,
      );
    }
    return rows;
  },
});

async function reachesRangeEnd({ rows, token, propsValue }: { rows: unknown[]; token: string; propsValue: EventStatsProps }): Promise<boolean> {
  const lastDate = dateOf(rows[rows.length - 1]);
  if (lastDate === undefined || !propsValue.date_grouping) {
    return false;
  }
  const newest = await fathomClient.aggregate({
    token,
    entity: 'event',
    siteId: propsValue.site_id,
    eventName: propsValue.event_name,
    aggregates: propsValue.metrics,
    dateGrouping: propsValue.date_grouping,
    dateFrom: propsValue.date_from,
    dateTo: propsValue.date_to,
    sortBy: 'timestamp:desc',
    limit: 1,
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

const EVENT_STATS_ROW_LIMIT = 1000;

type EventStatsProps = {
  site_id: string;
  event_name: string;
  metrics: string[];
  date_grouping?: string;
  date_from?: string;
  date_to?: string;
};
