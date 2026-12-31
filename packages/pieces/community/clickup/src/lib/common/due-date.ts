import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { clickupCommon } from './index';
import { RunLookups } from './run-lookups';

dayjs.extend(utc);
dayjs.extend(timezone);

async function toRequestDates({
  lookups,
  dueDate,
  includeDueTime,
  startDate,
  includeStartTime,
}: {
  lookups: RunLookups;
  dueDate: string | null | undefined;
  includeDueTime: unknown;
  startDate: string | null | undefined;
  includeStartTime: unknown;
}): Promise<RequestDates> {
  const due = readDate({ date: dueDate, includeTime: includeDueTime });
  const start = readDate({ date: startDate, includeTime: includeStartTime });
  const userTimezone =
    due?.isCalendarDay || start?.isCalendarDay
      ? await lookups.userTimezone()
      : 'UTC';
  return {
    ...(due
      ? {
          due_date: toEpoch({ taskDate: due, userTimezone }),
          due_date_time: due.hasTime,
        }
      : {}),
    ...(start
      ? {
          start_date: toEpoch({ taskDate: start, userTimezone }),
          start_date_time: start.hasTime,
        }
      : {}),
  };
}

function readDate({
  date,
  includeTime,
}: {
  date: string | null | undefined;
  includeTime: unknown;
}): TaskDate | undefined {
  if (!date) {
    return undefined;
  }
  const epoch = new Date(date).getTime();
  const isMidnight = isMidnightUtc(epoch);
  const hasTime =
    clickupCommon.optionalBooleanValue(includeTime) ?? !isMidnight;
  return { epoch, hasTime, isCalendarDay: !hasTime && isMidnight };
}

function toEpoch({
  taskDate,
  userTimezone,
}: {
  taskDate: TaskDate;
  userTimezone: string;
}): number {
  return taskDate.isCalendarDay
    ? middayOf({ epoch: taskDate.epoch, userTimezone })
    : taskDate.epoch;
}

function middayOf({
  epoch,
  userTimezone,
}: {
  epoch: number;
  userTimezone: string;
}): number {
  const day = dayjs.utc(epoch).format('YYYY-MM-DD');
  return dayjs.tz(`${day}T12:00:00`, userTimezone).valueOf();
}

function localTimeOf({
  epoch,
  userTimezone,
}: {
  epoch: number;
  userTimezone: string;
}): number {
  const time = dayjs.utc(epoch).format('YYYY-MM-DDTHH:mm:ss.SSS');
  return dayjs.tz(time, userTimezone).valueOf();
}

function isMidnightUtc(epoch: number): boolean {
  return epoch % DAY_IN_MS === 0;
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export const clickupDueDate = {
  toRequestDates,
  middayOf,
  localTimeOf,
  isMidnightUtc,
};

type TaskDate = { epoch: number; hasTime: boolean; isCalendarDay: boolean };
type RequestDates = {
  due_date?: number;
  due_date_time?: boolean;
  start_date?: number;
  start_date_time?: boolean;
};
