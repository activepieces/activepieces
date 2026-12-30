import { createAction, Property } from '@activepieces/pieces-framework';
import { outlookCalendarAuth } from '../auth';
import { outlookCalendarClient } from '../common/client';
import { outlookCalendarProps } from '../common/props';

import type { Event, OutlookCalendarAuthValue, OutlookCalendarPage } from '../common/types';
import { outlookCalendarCalendarEventListOutputSchema } from '../output-schemas';

export const listEventsAction = createAction({
  auth: outlookCalendarAuth,
  name: 'list_events',
  outputSchema: outlookCalendarCalendarEventListOutputSchema,
  classification: 'SEARCH',
  description: 'Get every event in a calendar, optionally filtered.',
  audience: 'human',
  aiMetadata: { description: 'Retrieves events from a specified Microsoft Outlook calendar. Leave the filter empty to fetch all events, or supply an OData $filter expression to narrow results to matching events. Use to look up or browse existing events. Read-only and idempotent.', idempotent: true },
  displayName: 'List Events',
  props: {
    calendarId: outlookCalendarProps.calendarId({ required: true }),
    filter: Property.LongText({
      displayName: 'Filter',
      required: false,
      description:
        'OData filter that narrows the events returned. Empty: all events.',
      placeholder: "start/dateTime ge '2026-01-01T00:00:00'",
    }),
  },
  async run({ propsValue, auth }) {
    const events = await collectAllEvents({
      auth,
      calendarId: propsValue.calendarId,
      filter: propsValue.filter,
    });
    return { value: events };
  },
});

async function collectAllEvents({
  auth,
  calendarId,
  filter,
}: {
  auth: OutlookCalendarAuthValue;
  calendarId: string;
  filter: string | undefined;
}): Promise<Event[]> {
  const path = `/me/calendars/${calendarId}/events`;
  const events: Event[] = [];
  let pageUrl: string | undefined = undefined;
  do {
    const page: OutlookCalendarPage<Event> = await outlookCalendarClient
      .list({
        auth,
        path,
        query: { $top: '100', ...(filter ? { $filter: filter } : {}) },
        pageUrl,
      })
      .get();
    events.push(...page.value);
    pageUrl = page['@odata.nextLink'];
  } while (pageUrl);
  return events;
}
