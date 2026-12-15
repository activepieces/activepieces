import { ActionContext, createAction, Property } from '@activepieces/pieces-framework';
import {
  HttpMethod,
  AuthenticationType,
  httpClient,
} from '@activepieces/pieces-common';
import { googleCalendarAuth, googleCalendarCommon, getAccessToken } from '../common';
import dayjs from 'dayjs';
import { calendarIdUtils } from '../common/calendar-id';

import { getEventsActionOutputSchema } from '../output-schemas';
export const getEventsProps = {
  calendar_id: googleCalendarCommon.calendarDropdown(),
  event_types: Property.StaticMultiSelectDropdown({
    displayName: 'Event Types',
    description: 'Only events of these types are returned. Leave empty for all types.',
    required: false,
    defaultValue: ['default', 'focusTime', 'outOfOffice'],
    options: {
      options: [
        {
          label: 'Default',
          value: 'default',
        },
        {
          label: 'Out of Office',
          value: 'outOfOffice',
        },
        {
          label: 'Focus Time',
          value: 'focusTime',
        },
        {
          label: 'Working Location',
          value: 'workingLocation',
        },
      ],
    },
  }),
  search: Property.ShortText({
    displayName: 'Search Term',
    description: 'Exact phrase matched against title, description, location and guests.',
    required: false,
  }),
  start_date: Property.DateTime({
    displayName: 'Start Time',
    description: 'Only events that end after this time.',
    required: false,
    width: 'half',
  }),
  end_date: Property.DateTime({
    displayName: 'End Time',
    description: 'Only events starting before this. Requires Start Time.',
    required: false,
    width: 'half',
  }),
  singleEvents: Property.Checkbox({
    displayName: 'Expand Recurring Events',
    description: 'Returns each occurrence of a recurring event separately.',
    required: false,
    defaultValue: false,
  }),
};

export async function runGetEvents(
  context: ActionContext<typeof googleCalendarAuth, typeof getEventsProps>
) {
  return runGetEventsWithLimit({ context, maxEvents: MAX_EVENTS });
}

export async function runGetEventsWithLimit({
  context,
  maxEvents,
}: {
  context: ActionContext<typeof googleCalendarAuth, typeof getEventsProps>;
  maxEvents: number;
}) {
  const {
    calendar_id: calendarId,
    start_date,
    end_date,
    search,
    event_types,
    singleEvents,
  } = context.propsValue;
  const token = await getAccessToken(context.auth);
  const baseQueryParams: Record<string, string> = {
    showDeleted: 'false',
  };

  if (singleEvents !== null && singleEvents !== undefined) {
    baseQueryParams['singleEvents'] = singleEvents ? 'true' : 'false';
  }

  if (search) {
    baseQueryParams['q'] = `"${search}"`;
  }

  if (start_date) {
    baseQueryParams['timeMin'] = dayjs(start_date).format(
      'YYYY-MM-DDTHH:mm:ss.sssZ'
    );
  }
  if (start_date && end_date) {
    baseQueryParams['timeMax'] = dayjs(end_date).format(
      'YYYY-MM-DDTHH:mm:ss.sssZ'
    );
  }
  const eventTypes = Array.isArray(event_types) ? event_types : [];
  const eventTypesQuery = eventTypes
    .map((type) => `eventTypes=${encodeURIComponent(type)}`)
    .join('&');
  const url = `${googleCalendarCommon.baseUrl}/calendars/${calendarIdUtils.encode(
    calendarId
  )}/events${eventTypesQuery ? `?${eventTypesQuery}` : ''}`;

  const deadline = Date.now() + DEADLINE_MS;
  const fetchPage = ({
    pageToken,
    pageSize,
  }: {
    pageToken?: string;
    pageSize: number;
  }) =>
    httpClient.sendRequest<EventsPage>({
      method: HttpMethod.GET,
      url,
      queryParams: {
        ...baseQueryParams,
        maxResults: String(pageSize),
        ...(pageToken ? { pageToken } : {}),
      },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
      timeout: Math.max(
        1_000,
        Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now())
      ),
    });
  const firstResponse = await fetchPage({
    pageSize: Math.min(PAGE_SIZE, maxEvents),
  });
  const firstItems = firstResponse.body.items ?? [];
  const items: unknown[] = [...firstItems];
  let outputBytes = Buffer.byteLength(JSON.stringify(firstItems));
  let lastBody: EventsPage = firstResponse.body;
  let pageToken = firstResponse.body.nextPageToken;
  while (
    pageToken &&
    items.length < maxEvents &&
    outputBytes < MAX_OUTPUT_BYTES &&
    deadline - Date.now() > MIN_REQUEST_BUDGET_MS
  ) {
    const response = await fetchPage({
      pageToken,
      pageSize: Math.min(PAGE_SIZE, maxEvents - items.length),
    });
    const pageItems = response.body.items ?? [];
    items.push(...pageItems);
    outputBytes += Buffer.byteLength(JSON.stringify(pageItems));
    lastBody = response.body;
    pageToken = response.body.nextPageToken;
  }

  const truncated = pageToken !== undefined;
  if (truncated) {
    console.warn(
      `[google-calendar] Get Events stopped after ${items.length} event(s); narrow the time range to get the rest.`
    );
  }
  return {
    status: firstResponse.status,
    headers: firstResponse.headers,
    body: {
      ...firstResponse.body,
      nextSyncToken: lastBody.nextSyncToken,
      items,
      nextPageToken: pageToken ?? null,
    },
    truncated,
  };
}

export const getEvents = createAction({
  auth: googleCalendarAuth,
  name: 'google_calendar_get_events',
  classification: 'SEARCH',
  description: 'Lists events in a calendar, with optional filters.',
  audience: 'human',
  aiMetadata: { description: 'Lists events from a Google Calendar, optionally filtered by a date range, search term, and event types, and can expand recurring events into individual instances. Use to look up or browse multiple events when you do not already have a specific event ID; use Get Event by ID for a single known event. Returns up to 5,000 events (less if the output passes about 10 MB); when `truncated` is true, more events exist: narrow the date range to get the rest. Read-only and idempotent.', idempotent: true },
  displayName: 'Get Events',
  propertyGroups: [
    {
      key: 'calendar',
      display: 'section',
      label: 'Calendar',
      icon: 'calendar',
      props: ['calendar_id'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['event_types', 'search', 'start_date', 'end_date', 'singleEvents'],
    },
  ],
  props: getEventsProps,
  outputSchema: getEventsActionOutputSchema,
  run: runGetEvents,
});


const PAGE_SIZE = 2500;
const MAX_EVENTS = 5000;
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024;
const DEADLINE_MS = 60_000;
const REQUEST_TIMEOUT_MS = 30_000;
const MIN_REQUEST_BUDGET_MS = 5_000;

type EventsPage = {
  items?: unknown[];
  nextPageToken?: string;
  nextSyncToken?: string;
  [key: string]: unknown;
};

export const AGENT_MAX_EVENTS = 250;
