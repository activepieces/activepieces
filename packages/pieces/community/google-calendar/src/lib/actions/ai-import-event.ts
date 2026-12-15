import { createAction, isNil, Property } from '@activepieces/pieces-framework';
import { googleCalendarCommon, googleCalendarAuth, createGoogleClient } from '../common';
import { eventOutputSchema } from '../output-schemas';
import { googleApiError } from '../common/google-error';
import { calendarIdUtils } from '../common/calendar-id';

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
      description:
        'Guests to add to the imported event: email addresses, or objects like {"email": "ann@example.com", "displayName": "Ann", "optional": true} (the shape Get Event returns; email, displayName, optional, responseStatus, comment and additionalGuests are kept, other fields are ignored). Each item may also be that object as JSON text.',
      required: false,
    }),
    recurrence: Property.Array({
      displayName: 'Recurrence',
      description:
        'RFC 5545 lines, e.g. "RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=10" or "EXDATE;VALUE=DATE:20260608".',
      required: false,
    }),
    reminder_minutes: Property.Array({
      displayName: 'Reminders (minutes before)',
      description:
        'Minutes before the start for each popup reminder, e.g. 10 and 60, or objects like {"method": "email", "minutes": 1440} (method "popup" or "email"; at most 5). Each item may also be that object as JSON text. Leave empty to use the calendar default reminders.',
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
    const attendeeList = toAttendees(attendees);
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
        calendarId: calendarIdUtils.decode(calendarId),
        requestBody: {
          iCalUID,
          summary,
          location: location ?? undefined,
          description: description ?? undefined,
          start,
          end,
          attendees: attendeeList.length > 0 ? attendeeList : undefined,
          recurrence: recurrenceLines.length > 0 ? recurrenceLines : undefined,
          reminders:
            reminderMinutes.length > 0
              ? {
                  useDefault: false,
                  overrides: reminderMinutes,
                }
              : undefined,
          transparency: transparency || undefined,
          visibility: visibility || undefined,
        },
      });

      return response.data;
    } catch (error: unknown) {
      const status = googleApiError.status(error);
      if (status === 403) {
        throw new Error(
          `Access denied while importing into calendar "${calendarId}". The calendar must be writable by the connected account, or Google may be rate-limiting the request. ${googleApiError.googleSaid(error)}`
        );
      }
      if (status === 404) {
        throw new Error(
          `Calendar "${calendarId}" was not found. Check the calendar ID. ${googleApiError.googleSaid(error)}`
        );
      }
      if (status === 400) {
        throw new Error(
          `Invalid import request. Check the iCal UID, Start and End, Time Zone (a valid IANA name such as "America/New_York"), Recurrence lines, Attendees and Reminders, and that the event is a default (non-special) event. ${googleApiError.googleSaid(error)}`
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

function toAttendees(values: unknown): ImportAttendee[] {
  return toList({ value: values, field: 'Attendees' }).flatMap((raw, index): ImportAttendee[] => {
    const label = `Attendee #${index + 1}`;
    const value = parseJsonItem({ value: raw, label });
    if (isNil(value)) {
      return [];
    }
    if (typeof value === 'string') {
      const email = value.trim();
      return email.length > 0 ? [{ email }] : [];
    }
    if (typeof value === 'object' && value !== null && 'email' in value && typeof value.email === 'string' && value.email.trim() !== '') {
      return [
        {
          email: value.email.trim(),
          displayName: 'displayName' in value ? nonEmptyString(value.displayName) : undefined,
          optional: 'optional' in value ? toBoolean({ value: value.optional, label }) : undefined,
          responseStatus: 'responseStatus' in value ? toResponseStatus({ value: value.responseStatus, label }) : undefined,
          comment: 'comment' in value ? nonEmptyString(value.comment) : undefined,
          additionalGuests: 'additionalGuests' in value && typeof value.additionalGuests === 'number' && Number.isInteger(value.additionalGuests) && value.additionalGuests >= 0 ? value.additionalGuests : undefined,
        },
      ];
    }
    throw new Error(
      `${label} is not valid: give an email address, or an object with a non-empty "email" (optionally "displayName", "optional", "responseStatus", "comment" and "additionalGuests"), e.g. {"email": "ann@example.com"}.`
    );
  });
}

function parseJsonItem({ value, label }: { value: unknown; label: string }): unknown {
  if (typeof value !== 'string' || !value.trim().startsWith('{')) {
    return value;
  }
  try {
    const parsed: unknown = JSON.parse(value.trim());
    return parsed;
  } catch {
    throw new Error(`${label} looks like JSON but could not be parsed: ${value.trim().slice(0, 100)}`);
  }
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function toBoolean({ value, label }: { value: unknown; label: string }): boolean | undefined {
  if (isNil(value) || value === '') {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === 'true' || text === 'false') {
    return text === 'true';
  }
  throw new Error(`${label} has "optional" ${JSON.stringify(value)}; use true or false.`);
}

function toResponseStatus({ value, label }: { value: unknown; label: string }): string | undefined {
  if (isNil(value) || value === '') {
    return undefined;
  }
  const match = typeof value === 'string' ? RESPONSE_STATUSES.find((status) => status.toLowerCase() === value.trim().toLowerCase()) : undefined;
  if (!match) {
    throw new Error(`${label} has "responseStatus" ${JSON.stringify(value)}; use one of ${RESPONSE_STATUSES.join(', ')}.`);
  }
  return match;
}

function toList({ value, field }: { value: unknown; field: string }): unknown[] {
  if (isNil(value)) {
    return [];
  }
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') {
      return [];
    }
    if (!text.startsWith('[')) {
      return [text];
    }
    const parsed = parseJson(text);
    if (!Array.isArray(parsed)) {
      throw new Error(`${field} looks like a JSON array but could not be parsed; give a list such as ["ann@example.com"].`);
    }
    return parsed;
  }
  throw new Error(`${field} must be a list.`);
}

function parseJson(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

function toReminderMinutes(values: unknown): ImportReminder[] {
  const reminders = toList({ value: values, field: 'Reminders' })
    .map((value, index) => ({ value, index }))
    .filter(({ value }) => !isNil(value) && !(typeof value === 'string' && value.trim() === ''))
    .map(({ value, index }) => toReminder({ value, index }));
  if (reminders.length > MAX_REMINDERS) {
    throw new Error(
      `Google Calendar allows at most ${MAX_REMINDERS} reminders per event; ${reminders.length} were given.`
    );
  }
  return reminders;
}

function toReminder({ value: raw, index }: { value: unknown; index: number }): ImportReminder {
  const value = parseJsonItem({ value: raw, label: `Reminder #${index + 1}` });
  if (typeof value === 'number' || typeof value === 'string') {
    return { method: 'popup', minutes: toMinutes({ value, label: `Popup reminder "${String(value)}"` }) };
  }
  if (typeof value === 'object' && value !== null && 'minutes' in value) {
    const method = 'method' in value && !isNil(value.method) ? value.method : 'popup';
    if (method !== 'popup' && method !== 'email') {
      throw new Error(
        `Reminder #${index + 1} has method ${JSON.stringify(method)}; use "popup" or "email".`
      );
    }
    const minutes = value.minutes;
    if (typeof minutes !== 'number' && typeof minutes !== 'string') {
      throw new Error(
        `Reminder #${index + 1} needs "minutes" as a whole number between 0 and 40320.`
      );
    }
    return { method, minutes: toMinutes({ value: minutes, label: `Reminder #${index + 1} minutes "${String(minutes)}"` }) };
  }
  throw new Error(
    `Reminder #${index + 1} is not valid: give minutes before the start (e.g. 10) or an object such as {"method": "popup", "minutes": 10}.`
  );
}

function toMinutes({ value, label }: { value: number | string; label: string }): number {
  if (typeof value === 'string' && value.trim() === '') {
    throw new Error(`${label} is empty; give a whole number of minutes between 0 and 40320.`);
  }
  if (typeof value === 'string' && !/^\d+$/.test(value.trim())) {
    throw new Error(`${label} is not a whole number of minutes between 0 and 40320.`);
  }
  const parsed = typeof value === 'number' ? value : Number(value.trim());
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 40320) {
    throw new Error(`${label} is not a whole number of minutes between 0 and 40320.`);
  }
  return parsed;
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
  if (DATE_ONLY.test(trimmed)) {
    throw new Error(
      `${field} "${trimmed}" is not a valid ISO 8601 date-time for a timed event: it has no time. Turn on the All-Day Event option to import an all-day event, or add a time, e.g. "${trimmed}T09:00:00Z".`
    );
  }
  const match = DATE_TIME.exec(trimmed);
  if (!match || !isRealDate(match[1]) || !isRealTime({ time: match[2], offset: match[5] })) {
    throw new Error(
      `${field} "${String(value ?? '')}" is not a valid ISO 8601 date-time. Use e.g. "2026-06-01T09:00:00-04:00", "2026-06-01T13:00:00Z", or "2026-06-01T09:00" together with Time Zone.`
    );
  }
  const [, date, time, seconds, fraction, offset] = match;
  const dateTime = `${date}T${time}:${seconds ?? '00'}${fraction ? `.${fraction.slice(0, 3)}` : ''}`;
  if (offset) {
    return { dateTime: `${dateTime}${normalizeOffset(offset)}`, timeZone };
  }
  if (!timeZone) {
    throw new Error(
      `${field} "${trimmed}" has no UTC offset, so Time Zone is required (e.g. "America/New_York"). Alternatively include an offset such as "-04:00" or "Z".`
    );
  }
  return { dateTime, timeZone };
}

function normalizeOffset(offset: string): string {
  if (offset.toUpperCase() === 'Z') {
    return 'Z';
  }
  const digits = offset.slice(1).replace(':', '');
  return `${offset[0]}${digits.slice(0, 2)}:${digits.slice(2)}`;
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
  if (offset && offset.toUpperCase() !== 'Z') {
    const digits = offset.slice(1).replace(':', '');
    const offsetHours = Number(digits.slice(0, 2));
    const offsetMinutes = Number(digits.slice(2));
    return offsetHours <= 14 && offsetMinutes <= 59;
  }
  return true;
}

const MAX_REMINDERS = 5;
const RESPONSE_STATUSES = ['needsAction', 'declined', 'tentative', 'accepted'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})[Tt ](\d{2}:\d{2})(?::([0-5]\d)(?:\.(\d+))?)?([Zz]|[+-]\d{2}:?\d{2})?$/;

type ImportAttendee = {
  email: string;
  displayName?: string;
  optional?: boolean;
  responseStatus?: string;
  comment?: string;
  additionalGuests?: number;
};
type ImportReminder = { method: 'popup' | 'email'; minutes: number };
