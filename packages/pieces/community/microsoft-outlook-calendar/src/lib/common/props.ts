import { DropdownState, Property } from '@activepieces/pieces-framework';

import { outlookCalendarAuth } from '../auth';
import { outlookCalendarClient } from './client';

import type {
  Calendar,
  OutlookCalendarAuthValue,
  OutlookCalendarPage,
  TimeZoneInformation,
} from './types';

function calendarId<R extends boolean>({
  required,
  displayName = 'Calendar',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    displayName,
    description,
    required,
    auth: outlookCalendarAuth,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({ placeholder: NO_AUTH_PLACEHOLDER });
      }
      const calendars = await listAllCalendars({ auth });
      return {
        disabled: false,
        options: calendars.map((calendar) => ({
          label: calendar.name ?? '',
          value: calendar.id ?? '',
        })),
      };
    },
  });
}

function timezone<R extends boolean>({
  required,
  displayName = 'Time Zone',
  description,
}: PropParams<R>) {
  return Property.Dropdown({
    displayName,
    description,
    required,
    auth: outlookCalendarAuth,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({ placeholder: NO_AUTH_PLACEHOLDER });
      }
      const response: OutlookCalendarPage<TimeZoneInformation> = await outlookCalendarClient
        .create({ auth })
        .api('/me/outlook/supportedTimeZones')
        .get();
      return {
        disabled: false,
        options: response.value.map((tz) => ({
          label: tz.displayName ?? '',
          value: tz.alias ?? '',
        })),
      };
    },
  });
}

async function listAllCalendars({ auth }: { auth: OutlookCalendarAuthValue }): Promise<Calendar[]> {
  const calendars: Calendar[] = [];
  let pageUrl: string | undefined = undefined;
  do {
    const page: OutlookCalendarPage<Calendar> = await outlookCalendarClient
      .list({ auth, path: '/me/calendars', pageUrl })
      .get();
    calendars.push(...page.value);
    pageUrl = page['@odata.nextLink'];
  } while (pageUrl);
  return calendars;
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

export const outlookCalendarProps = { calendarId, timezone };

const NO_AUTH_PLACEHOLDER = 'Connect your Microsoft account first.';

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
