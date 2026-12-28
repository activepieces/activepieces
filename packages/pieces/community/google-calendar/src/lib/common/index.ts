import { Property } from '@activepieces/pieces-framework';
import { getCalendars, getColors, getEventDropdownState } from './helper';
import { googleCalendarAuth, GoogleCalendarAuthValue, getAccessToken } from '../auth';

export { googleCalendarAuth, GoogleCalendarAuthValue, getAccessToken, createGoogleClient, googleCalendarScopes } from '../auth';

function dropdownPlaceholder({ incomplete, capped }: { incomplete: boolean; capped: boolean }): string | undefined {
  if (incomplete) {
    return 'Some events could not be loaded; the list is incomplete.';
  }
  if (capped) {
    return 'Showing the first 250 upcoming events.';
  }
  return undefined;
}

export const googleCalendarCommon = {
  baseUrl: 'https://www.googleapis.com/calendar/v3',
  calendarDropdown: (minAccessRole?: 'writer') => {
    return Property.Dropdown<string,true,typeof googleCalendarAuth>({
      auth: googleCalendarAuth,
      displayName: 'Calendar',
      refreshers: [],
      required: true,
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Google account first',
            options: [],
          };
        }
        const authValue = auth as GoogleCalendarAuthValue;
        const calendars = await getCalendars(authValue, minAccessRole);
        return {
          disabled: false,
          options: calendars.map((calendar) => {
            return {
              label: calendar.summary,
              value: calendar.id,
            };
          }),
        };
      },
    });
  },
  eventDropdown: (required = false) => {
    return Property.Dropdown<string,boolean,typeof googleCalendarAuth>({
      displayName: 'Event',
      description: 'Upcoming events in the next 12 months (first 250).',
      refreshers: ['calendar_id'],
      required: required,
      auth: googleCalendarAuth,
      options: async ({ auth, calendar_id }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Google account first',
            options: [],
          };
        }
        if (!calendar_id) {
          return {
            disabled: true,
            placeholder: 'Select a calendar first',
            options: [],
          };
        }
        const authValue = auth as GoogleCalendarAuthValue;
        const state = await getEventDropdownState({
          authProp: authValue,
          calendarId: calendar_id as string,
        });
        if (state.error !== undefined) {
          return {
            disabled: true,
            placeholder: `Could not load events: ${state.error}`,
            options: [],
          };
        }
        return {
          disabled: false,
          options: state.options,
          placeholder: dropdownPlaceholder(state),
        };
      },
    });
  },
  colorId: (description?: string) =>
    Property.Dropdown({
      auth: googleCalendarAuth,
      displayName: 'Color',
      description,
      refreshers: [],
      required: false,
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Google account first',
            options: [],
          };
        }
        const response = await getColors(auth as GoogleCalendarAuthValue);
        return {
          disabled: false,
          options: Object.entries(response.event).map(([key, value]) => {
            return {
              label: value.background,
              value: key,
            };
          }),
        };
      },
    }),
};
