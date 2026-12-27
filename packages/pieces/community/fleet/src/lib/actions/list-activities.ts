import { createAction, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { activityOutputSchema, FleetActivity, fleetActivity } from '../common/activity';
import { FleetCredentials } from '../common/client';
import { fleetProps } from '../common/props';

export const listActivitiesAction = createAction({
  auth: fleetAuth,
  name: 'list_activities',
  classification: 'SEARCH',
  displayName: 'List Activities',
  description: 'Searches the Fleet activity feed (audit log), newest first.',
  audience: 'both',
  aiMetadata: {
    description:
      'Search the Fleet audit activity feed newest first, filtered by activity types, a date window (start_date and end_date as ISO 8601 dates or date-times, for example 2026-12-01 or 2026-12-01T00:00:00Z; a date-only end_date covers that whole day) or text (actor name/email). Use it to answer who did what and when, or to find a script execution ID. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    activity_types: fleetProps.activityTypes(),
    other_activity_types: fleetProps.otherActivityTypes(),
    query: Property.ShortText({
      displayName: 'Search',
      description: 'Name or email of the user who did it.',
      placeholder: 'jane@example.com',
      required: false,
    }),
    start_date: Property.ShortText({
      displayName: 'From',
      description: 'ISO 8601 date or date-time. Only activities at or after it. Leave empty for no start.',
      placeholder: '2026-12-01T00:00:00Z',
      required: false,
    }),
    end_date: Property.ShortText({
      displayName: 'To',
      description: 'ISO 8601 date or date-time. Only activities at or before it; a date without a time covers that whole day. Leave empty for no end.',
      placeholder: '2026-12-01T00:00:00Z',
      required: false,
    }),
    limit: fleetProps.limit({ defaultValue: 50, max: 500 }),
  },
  outputSchema: {
    fields: [
      { key: 'activities', label: 'Activities', labelKey: 'type', listItems: activityOutputSchema.fields },
      { key: 'count', label: 'Activities Returned', format: 'number' },
      { key: 'has_more', label: 'More Activities Available', format: 'boolean' },
    ],
  },
  async run(context) {
    const limit = fleetProps.clampLimit({ value: context.propsValue.limit, defaultValue: 50, max: 500 });
    const filter = fleetActivity.buildTypeFilter({ selected: context.propsValue.activity_types, other: context.propsValue.other_activity_types });
    return listActivities({
      auth: context.auth.props,
      limit,
      filter,
      query: context.propsValue.query?.trim(),
      ...resolveWindow({ startDate: context.propsValue.start_date, endDate: context.propsValue.end_date }),
    });
  },
});

export const fleetActivities = { listActivities, toIso, resolveWindow };

async function listActivities({ auth, limit, filter, query, start, end }: ListActivitiesParams): Promise<{ activities: FleetActivity[]; count: number; has_more: boolean }> {
  const singleType = filter !== null && filter.size === 1 ? [...filter][0] : undefined;
  let matched: FleetActivity[] = [];
  let hasNext = false;
  for (let page = 0; page < MAX_PAGES && matched.length < limit; page++) {
    const result = await fleetActivity.fetchActivityPage({
      auth,
      page,
      perPage: PAGE_SIZE,
      query: { query, activity_type: singleType, start_created_at: start, end_created_at: end },
    });
    matched = [...matched, ...result.activities.filter((activity) => fleetActivity.matchesTypes({ activity, filter }))];
    hasNext = result.hasNext;
    if (!hasNext) {
      break;
    }
  }
  const trimmed = matched.slice(0, limit);
  return { activities: trimmed, count: trimmed.length, has_more: matched.length > limit || hasNext };
}

function resolveWindow({ startDate, endDate }: { startDate: unknown; endDate: unknown }): { start: string | undefined; end: string | undefined } {
  const start = toIso({ value: startDate, name: 'From', endOfDay: false });
  const end = toIso({ value: endDate, name: 'To', endOfDay: true });
  if (start !== undefined && end !== undefined && start > end) {
    throw new Error('From must be on or before To.');
  }
  return { start, end };
}

function toIso({ value, name, endOfDay }: { value: unknown; name: string; endOfDay: boolean }): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const text = String(value).trim();
  if (text.length === 0) {
    return undefined;
  }
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const date = new Date(dateOnly ? `${text}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z` : text);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${name} is not a valid date.`);
  }
  return date.toISOString();
}

const PAGE_SIZE = 100;
const MAX_PAGES = 20;

type ListActivitiesParams = {
  auth: FleetCredentials;
  limit: number;
  filter: Set<string> | null;
  query: string | undefined;
  start: string | undefined;
  end: string | undefined;
};
