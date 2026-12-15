import { createAction, isNil, Property } from '@activepieces/pieces-framework';
import { googleCalendarCommon, googleCalendarAuth, createGoogleClient } from '../common';
import { eventOutputSchema } from '../output-schemas';

export const aiImportEvent = createAction({
  auth: googleCalendarAuth,
  name: 'google_calendar_import_event',
  classification: 'WRITE',
  displayName: 'Import Event',
  description:
    'Import an event (by iCalUID) into a Google Calendar with the fields you provide, using events.import.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Import an event into a calendar by its iCalUID (the events.import primitive, distinct from creating a brand-new event or moving one). Only the fields you pass are written: title, start/end (timed: ISO 8601 with an offset such as "2026-06-01T09:00:00-04:00", or wall-clock "2026-06-01T09:00" plus timeZone, which is then required; all-day: "YYYY-MM-DD" with End exclusive), location, description, attendees, recurrence rules, time zone, reminders, show-as and visibility. It does NOT read or copy the source event, so anything you leave out (conference/Meet link, attachments, colors, extra properties) is not carried over; fetch the source with google_calendar_get_event first and pass its values. Re-importing the same iCalUID updates the existing copy rather than duplicating it. Resolve calendarId via google_calendar_list_calendars (default "primary"). Only default (non-special) events can be imported. Not idempotent: each import can create or mutate the destination copy.',
    idempotent: false,
  },
  props: {
    calendar_id: googleCalendarCommon.calendarDropdown('writer'),
    ical_uid: Property.ShortText({
      displayName: 'iCal UID',
      description:
        'The event\'s iCalUID (its globally unique identifier, e.g. "abc123@google.com"). This is the dedup key: re-importing the same UID updates the existing copy.',
      required: true,
    }),
    summary: Property.ShortText({
      displayName: 'Title',
      description: 'Title (summary) of the imported event.',
      required: true,
    }),
    start_date_time: Property.ShortText({
      displayName: 'Start Time',
      description:
        'Timed event: ISO 8601 with an offset (e.g. "2026-06-01T09:00:00-04:00" or "2026-06-01T13:00:00Z"), or wall-clock time without an offset (e.g. "2026-06-01T09:00") together with Time Zone. All-day event: a date (YYYY-MM-DD).',
      required: true,
    }),
    end_date_time: Property.ShortText({
      displayName: 'End Time',
      description:
        'Same format as Start Time. Timed event: e.g. "2026-06-01T10:00:00-04:00" or "2026-06-01T10:00" with Time Zone. All-day event: a date (YYYY-MM-DD), exclusive.',
      required: true,
    }),
    location: Property.ShortText({
      displayName: 'Location',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'Description of the event. You can use HTML tags here.',
      required: false,
    }),
    all_day: Property.Checkbox({
      displayName: 'All-Day Event',
      description:
        'Import as an all-day event. Start and End are then read as dates (YYYY-MM-DD); End is exclusive, so a one-day event on June 1 ends on June 2.',
      required: false,
      defaultValue: false,
    }),
    time_zone: Property.ShortText({
      displayName: 'Time Zone',
      description:
        'IANA time zone for the start and end, e.g. "America/New_York". A start or end without an offset (e.g. "2026-06-01T09:00") is read as wall-clock time in this zone. Required for a timed event whose Start or End has no offset, and when Recurrence is set on a timed event.',
      required: false,
    }),
    attendees: Property.Array({
      displayName: 'Attendees',
      description: 'Email addresses of the guests to add to the imported event.',
      required: false,
    }),
    recurrence: Property.Array({
      displayName: 'Recurrence',
      description:
        'RFC 5545 lines, e.g. "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=10" or "EXDATE;VALUE=DATE:20260608".',
      required: false,
    }),
    reminder_minutes: Property.Array({
      displayName: 'Popup Reminders (minutes before)',
      description:
        'Minutes before the start for each popup reminder, e.g. 10 and 60 (at most 5). Leave empty to use the calendar default reminders.',
      required: false,
    }),
    transparency: Property.StaticDropdown({
      displayName: 'Show As',
      required: false,
      options: {
        options: [
          { label: 'Busy', value: 'opaque' },
          { label: 'Free', value: 'transparent' },
        ],
      },
    }),
    visibility: Property.StaticDropdown({
      displayName: 'Visibility',
      required: false,
      options: {
        options: [
          { label: 'Calendar default', value: 'default' },
          { label: 'Public', value: 'public' },
          { label: 'Private', value: 'private' },
        ],
      },
    }),
  },
  outputSchema: eventOutputSchema,
  async run(context) {
    const {
      calendar_id: calendarId,
      ical_uid: iCalUID,
      summary,
      start_date_time,
      end_date_time,
      location,
      description,
      all_day,
      time_zone,
      attendees,
      recurrence,
      reminder_minutes,
      transparency,
      visibility,
    } = context.propsValue;

    const timeZone = time_zone?.trim() || undefined;
    const recurrenceLines = toStrings(recurrence);
    const attendeeEmails = toStrings(attendees);
    const reminderMinutes = toReminderMinutes(reminder_minutes);
    if (!all_day && recurrenceLines.length > 0 && !timeZone) {
      throw new Error(
        'Time Zone is required when Recurrence is set on a timed event, e.g. "America/New_York".'
      );
    }
    const start = toEventTime({ field: 'Start Time', value: start_date_time, allDay: all_day ?? false, timeZone });
    const end = toEventTime({ field: 'End Time', value: end_date_time, allDay: all_day ?? false, timeZone });

    const { calendar: googleCalendar } = await import('@googleapis/calendar');
    const authClient = await createGoogleClient(context.auth);
    const calendar = googleCalendar({ version: 'v3', auth: authClient });

    try {
      const response = await calendar.events.import({
        calendarId,
        requestBody: {
          iCalUID,
          summary,
          location: location ?? undefined,
          description: description ?? undefined,
          start,
          end,
          attendees:
            attendeeEmails.length > 0
              ? attendeeEmails.map((email) => ({ email }))
              : undefined,
          recurrence: recurrenceLines.length > 0 ? recurrenceLines : undefined,
          reminders:
            reminderMinutes.length > 0
              ? {
                  useDefault: false,
                  overrides: reminderMinutes.map((minutes) => ({
                    method: 'popup',
                    minutes,
                  })),
                }
              : undefined,
          transparency: transparency || undefined,
          visibility: visibility || undefined,
        },
      });

      return response.data;
    } catch (error: unknown) {
      const status = errorStatus(error);
      if (status === 403) {
        throw new Error(
          `Access denied while importing into calendar "${calendarId}". The calendar must be writable.`
        );
      }
      if (status === 400) {
        throw new Error(
          `Invalid import request. Ensure iCalUID, start, and end are provided and that the event is a default (non-special) event. (${errorMessage(error)})`
        );
      }
      throw error;
    }
  },
});

function toStrings(values: unknown[] | undefined): string[] {
  return (values ?? [])
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter((value) => value.length > 0);
}

function toReminderMinutes(values: unknown[] | undefined): number[] {
  const minutes = (values ?? [])
    .filter((value) => !isNil(value) && String(value).trim() !== '')
    .map((value) => {
      const parsed = typeof value === 'number' ? value : Number(String(value).trim());
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 40320) {
        throw new Error(
          `Popup reminder "${String(value)}" is not a whole number of minutes between 0 and 40320.`
        );
      }
      return parsed;
    });
  if (minutes.length > MAX_REMINDERS) {
    throw new Error(
      `Google Calendar allows at most ${MAX_REMINDERS} reminders per event; ${minutes.length} were given.`
    );
  }
  return minutes;
}

function toEventTime({
  field,
  value,
  allDay,
  timeZone,
}: {
  field: string;
  value: unknown;
  allDay: boolean;
  timeZone: string | undefined;
}): { date?: string; dateTime?: string; timeZone?: string } {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (allDay) {
    if (!DATE_ONLY.test(trimmed) || !isRealDate(trimmed)) {
      throw new Error(
        `${field} "${String(value ?? '')}" is not a valid date. All-day events need a date in YYYY-MM-DD format, e.g. 2026-06-01.`
      );
    }
    return { date: trimmed, timeZone };
  }
  const match = DATE_TIME.exec(trimmed);
  if (!match || !isRealDate(match[1]) || !isRealTime({ time: match[2], offset: match[4] })) {
    throw new Error(
      `${field} "${String(value ?? '')}" is not a valid ISO 8601 date-time. Use e.g. "2026-06-01T09:00:00-04:00", "2026-06-01T13:00:00Z", or "2026-06-01T09:00" together with Time Zone.`
    );
  }
  const [, date, time, seconds, offset] = match;
  const dateTime = `${date}T${time}${seconds ?? ':00'}`;
  if (offset) {
    return { dateTime: `${dateTime}${offset}`, timeZone };
  }
  if (!timeZone) {
    throw new Error(
      `${field} "${trimmed}" has no UTC offset, so Time Zone is required (e.g. "America/New_York"). Alternatively include an offset such as "-04:00" or "Z".`
    );
  }
  return { dateTime, timeZone };
}

function isRealDate(date: string): boolean {
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isRealTime({ time, offset }: { time: string; offset: string | undefined }): boolean {
  const [hours, minutes] = time.split(':').map(Number);
  if (hours > 23 || minutes > 59) {
    return false;
  }
  if (offset && offset !== 'Z') {
    const [offsetHours, offsetMinutes] = offset.slice(1).split(':').map(Number);
    return offsetHours <= 14 && offsetMinutes <= 59;
  }
  return true;
}

function errorStatus(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const response = 'response' in error ? error.response : undefined;
  if (typeof response === 'object' && response !== null && 'status' in response) {
    return response.status;
  }
  return 'code' in error ? error.code : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MAX_REMINDERS = 5;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:[0-5]\d(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;
