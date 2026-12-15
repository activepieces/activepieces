import { createAction, isNil, Property } from '@activepieces/pieces-framework';
import {
  HttpRequest,
  HttpMethod,
  AuthenticationType,
  httpClient,
} from '@activepieces/pieces-common';
import {
  googleCalendarCommon,
  googleCalendarAuth,
  getAccessToken,
  GoogleCalendarAuthValue,
} from '../common';
import { getCalendars } from '../common/helper';
import { findFreeSlotsActionOutputSchema } from '../output-schemas';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { calendarIdUtils } from '../common/calendar-id';
import { freeBusyErrors } from '../common/free-busy-errors';

dayjs.extend(utc);

interface FreeBusyResponse {
  kind: 'calendar#freeBusy';
  timeMin: string;
  timeMax: string;
  calendars: {
    [calendarId: string]: {
      busy: { start: string; end: string }[];
      errors?: { domain: string; reason: string }[];
    };
  };
}

interface Interval {
  start: number;
  end: number;
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const current = sorted[i];
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

function complement(
  busy: Interval[],
  windowStart: number,
  windowEnd: number
): Interval[] {
  const free: Interval[] = [];
  let cursor = windowStart;
  for (const block of busy) {
    if (block.start > cursor) {
      free.push({ start: cursor, end: Math.min(block.start, windowEnd) });
    }
    cursor = Math.max(cursor, block.end);
    if (cursor >= windowEnd) {
      break;
    }
  }
  if (cursor < windowEnd) {
    free.push({ start: cursor, end: windowEnd });
  }
  return free.filter((interval) => interval.end > interval.start);
}

function workingRangesForDay({
  startHour,
  endHour,
}: {
  startHour: number;
  endHour: number;
}): { from: number; to: number }[] {
  if (endHour > startHour) {
    return [{ from: startHour, to: endHour }];
  }
  return [
    { from: 0, to: endHour },
    { from: startHour, to: 24 },
  ];
}

function clipToWorkingHours({
  free,
  startHour,
  endHour,
}: {
  free: Interval[];
  startHour: number;
  endHour: number;
}): Interval[] {
  const ranges = workingRangesForDay({ startHour, endHour });
  const clipped: Interval[] = [];
  for (const interval of free) {
    let dayCursor = dayjs.utc(interval.start).startOf('day');
    while (dayCursor.valueOf() < interval.end) {
      for (const range of ranges) {
        const slotStart = Math.max(
          interval.start,
          dayCursor.add(range.from, 'hour').valueOf()
        );
        const slotEnd = Math.min(
          interval.end,
          dayCursor.add(range.to, 'hour').valueOf()
        );
        if (slotEnd > slotStart) {
          clipped.push({ start: slotStart, end: slotEnd });
        }
      }
      dayCursor = dayCursor.add(1, 'day');
    }
  }
  return mergeIntervals(clipped);
}

function toWorkingHours({
  start,
  end,
}: {
  start: unknown;
  end: unknown;
}): { startHour: number; endHour: number } | undefined {
  if (isBlank(start) && isBlank(end)) {
    return undefined;
  }
  if (isBlank(start) || isBlank(end)) {
    if (!isBlank(start)) {
      toHour({ field: 'Working Hours Start', value: start });
    }
    if (!isBlank(end)) {
      toHour({ field: 'Working Hours End', value: end });
    }
    return undefined;
  }
  const startHour = toHour({ field: 'Working Hours Start', value: start });
  const endHour = toHour({ field: 'Working Hours End', value: end });
  const fullDay = startHour === 0 && endHour === 24;
  if (!fullDay && startHour % 24 === endHour % 24) {
    throw new Error(
      'Working Hours Start and Working Hours End are the same hour. Use different hours (an end before the start wraps past midnight, e.g. 22 to 6), or leave both empty for the full window.'
    );
  }
  return { startHour, endHour };
}

function isBlank(value: unknown): boolean {
  return isNil(value) || (typeof value === 'string' && value.trim() === '');
}

function toHour({ field, value }: { field: string; value: unknown }): number {
  const hour = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : Number.NaN;
  if (!Number.isInteger(hour) || hour < 0 || hour > 24) {
    throw new Error(
      `${field} "${String(value)}" must be a whole hour from 0 to 24 (UTC).`
    );
  }
  return hour;
}

export const findFreeSlots = createAction({
  auth: googleCalendarAuth,
  name: 'google_calendar_find_free_slots',
  classification: 'SEARCH',
  displayName: 'Find Free Time Slots',
  description:
    'Computes open time slots shared across one or more calendars within a window, by inverting their busy blocks.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Return the OPEN time slots common to the selected calendars within a window — the inverse of their combined busy blocks, optionally filtered to a minimum duration and to working hours. Use this instead of Find Busy/Free Periods (which returns only busy blocks and forces you to invert and reconcile them yourself) when you need the actual free intervals to answer "when can everyone meet". Idempotent because it performs no writes, but the result depends entirely on the window: pass absolute start/end times, since a window relative to "now" yields a shifting set of slots.',
    idempotent: true,
  },
  props: {
    calendar_ids: Property.MultiSelectDropdown({
      auth: googleCalendarAuth,
      displayName: 'Calendars',
      description:
        'The calendars whose schedules must all be free. A slot is returned only when it is open on every selected calendar.',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your account first',
            options: [],
          };
        }
        const authProp = auth as GoogleCalendarAuthValue;
        const calendars = await getCalendars(authProp);
        return {
          disabled: false,
          options: calendars.map((calendar) => ({
            label: calendar.summary,
            value: calendar.id,
          })),
        };
      },
    }),
    start_date: Property.DateTime({
      displayName: 'Window Start',
      description:
        'Start of the search window, as an absolute ISO 8601 timestamp (e.g. "2026-06-01T09:00:00Z"). Prefer absolute times over relative ones.',
      required: true,
    }),
    end_date: Property.DateTime({
      displayName: 'Window End',
      description:
        'End of the search window, as an absolute ISO 8601 timestamp (e.g. "2026-06-05T18:00:00Z").',
      required: true,
    }),
    min_duration_minutes: Property.Number({
      displayName: 'Minimum Slot Duration (minutes)',
      description:
        'Discard any open slot shorter than this many minutes. Leave empty to return every open slot regardless of length.',
      required: false,
    }),
    working_hours_start: Property.Number({
      displayName: 'Working Hours Start (hour 0-24)',
      description:
        'If set together with Working Hours End, each day\'s open slots are clipped to this hour range, interpreted in UTC (not the calendar\'s local time zone). Example: 9 for 09:00 UTC. Whole hours 0-24. Ignored unless Working Hours End is also set; leave both unset to return slots across the full window.',
      required: false,
    }),
    working_hours_end: Property.Number({
      displayName: 'Working Hours End (hour 0-24)',
      description:
        'Upper bound of the daily working-hours window, in UTC. Example: 17 for 17:00 UTC. Whole hours 0-24. An end before the start wraps past midnight (e.g. 22 to 6). Ignored unless Working Hours Start is also set.',
      required: false,
    }),
  },
  outputSchema: findFreeSlotsActionOutputSchema,
  async run(context) {
    const {
      calendar_ids,
      start_date,
      end_date,
      min_duration_minutes,
      working_hours_start,
      working_hours_end,
    } = context.propsValue;
    const token = await getAccessToken(context.auth);

    const workingHours = toWorkingHours({ start: working_hours_start, end: working_hours_end });

    const windowStart = dayjs(start_date).valueOf();
    const windowEnd = dayjs(end_date).valueOf();
    if (windowEnd <= windowStart) {
      throw new Error('Window End must be after Window Start.');
    }

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url: `${googleCalendarCommon.baseUrl}/freeBusy`,
      body: {
        timeMin: dayjs(start_date).toISOString(),
        timeMax: dayjs(end_date).toISOString(),
        items: calendar_ids.map((id) => ({ id: calendarIdUtils.decode(id) })),
      },
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
    };

    const response = await httpClient.sendRequest<FreeBusyResponse>(request);

    const allBusy: Interval[] = [];
    const calendarErrors: {
      calendarId: string;
      errors: { domain: string; reason: string }[];
    }[] = [];
    for (const calendarId of Object.keys(response.body.calendars)) {
      const calendarResult = response.body.calendars[calendarId];
      if (calendarResult.errors?.length) {
        calendarErrors.push({ calendarId, errors: calendarResult.errors });
        continue;
      }
      const blocks = calendarResult.busy ?? [];
      for (const block of blocks) {
        allBusy.push({
          start: dayjs(block.start).valueOf(),
          end: dayjs(block.end).valueOf(),
        });
      }
    }

    if (calendarErrors.length > 0) {
      throw new Error(
        `Could not read availability for calendar(s): ${calendarErrors
          .map((entry) =>
            freeBusyErrors.describeCalendar({ calendarId: entry.calendarId, reasons: entry.errors.map((error) => error.reason) })
          )
          .join('; ')}. A slot can only be marked free if every selected calendar is free, so free slots cannot be computed while any of them are unreadable.`
      );
    }

    const mergedBusy = mergeIntervals(allBusy);
    let freeIntervals = complement(mergedBusy, windowStart, windowEnd);

    if (workingHours) {
      freeIntervals = clipToWorkingHours({
        free: freeIntervals,
        startHour: workingHours.startHour,
        endHour: workingHours.endHour,
      });
    }

    if (min_duration_minutes !== undefined && min_duration_minutes > 0) {
      const minMs = min_duration_minutes * 60 * 1000;
      freeIntervals = freeIntervals.filter(
        (interval) => interval.end - interval.start >= minMs
      );
    }

    const freeSlots = freeIntervals.map((interval) => ({
      start: dayjs(interval.start).toISOString(),
      end: dayjs(interval.end).toISOString(),
      duration_minutes: Math.round((interval.end - interval.start) / 60000),
    }));

    return {
      free_slots: freeSlots,
      count: freeSlots.length,
    };
  },
});
