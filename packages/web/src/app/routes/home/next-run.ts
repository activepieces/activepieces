import { isNil, tryCatchSync } from '@activepieces/core-utils';
import {
  FlowStatus,
  FlowTriggerType,
  PopulatedFlow,
  TriggerSourceScheduleType,
} from '@activepieces/shared';

function nextRunAt({
  flow,
  now = new Date(),
}: {
  flow: PopulatedFlow;
  now?: Date;
}): Date | null {
  if (flow.status !== FlowStatus.ENABLED || isNil(flow.publishedVersionId)) {
    return null;
  }
  const cron = cronOf(flow);
  if (isNil(cron)) {
    return null;
  }
  const fields = parse(cron.expression);
  if (isNil(fields)) {
    return null;
  }
  const offset = offsetMinutes({ timeZone: cron.timeZone, at: now });
  const local = new Date(
    (Math.floor(now.getTime() / 60_000) + 1 + offset) * 60_000,
  );
  const end = local.getTime() + SEARCH_DAYS * DAY_MS;
  let cursor = local.getTime();
  while (cursor < end) {
    const at = new Date(cursor);
    if (!dayMatches({ fields, at })) {
      cursor = Date.UTC(
        at.getUTCFullYear(),
        at.getUTCMonth(),
        at.getUTCDate() + 1,
      );
      continue;
    }
    if (!fields.hour.has(at.getUTCHours())) {
      cursor = Date.UTC(
        at.getUTCFullYear(),
        at.getUTCMonth(),
        at.getUTCDate(),
        at.getUTCHours() + 1,
      );
      continue;
    }
    if (fields.minute.has(at.getUTCMinutes())) {
      return toInstant({ wallClock: cursor, timeZone: cron.timeZone });
    }
    cursor += 60_000;
  }
  return null;
}

function toInstant({
  wallClock,
  timeZone,
}: {
  wallClock: number;
  timeZone: string;
}): Date {
  const guess =
    wallClock -
    offsetMinutes({ timeZone, at: new Date(wallClock) }) * 60_000;
  const offsetAtGuess = offsetMinutes({ timeZone, at: new Date(guess) });
  return new Date(wallClock - offsetAtGuess * 60_000);
}

function cronOf(
  flow: PopulatedFlow,
): { expression: string; timeZone: string } | null {
  const schedule = flow.triggerSource?.schedule;
  if (!isNil(schedule)) {
    return schedule.type === TriggerSourceScheduleType.CRON_EXPRESSION
      ? { expression: schedule.cronExpression, timeZone: schedule.timezone }
      : null;
  }
  const trigger = flow.version.trigger;
  if (
    trigger.type !== FlowTriggerType.PIECE ||
    trigger.settings.pieceName !== SCHEDULE_PIECE_NAME
  ) {
    return null;
  }
  const expression = trigger.settings.input['cron_expression'];
  const timeZone = trigger.settings.input['timezone'];
  if (typeof expression !== 'string') {
    return null;
  }
  return {
    expression,
    timeZone: typeof timeZone === 'string' ? timeZone : 'UTC',
  };
}

function parse(expression: string): CronFields | null {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) {
    return null;
  }
  const [minute, hour, day, month, weekday] = parts;
  const minutes = field({ text: minute, min: 0, max: 59 });
  const hours = field({ text: hour, min: 0, max: 23 });
  const days = field({ text: day, min: 1, max: 31 });
  const months = field({ text: month, min: 1, max: 12 });
  const weekdays = field({ text: weekday, min: 0, max: 7 });
  if (
    isNil(minutes) ||
    isNil(hours) ||
    isNil(days) ||
    isNil(months) ||
    isNil(weekdays)
  ) {
    return null;
  }
  return {
    minute: minutes,
    hour: hours,
    day: days,
    month: months,
    weekday: new Set([...weekdays].map((value) => value % 7)),
    anyDay: day === '*',
    anyWeekday: weekday === '*',
  };
}

function field({
  text,
  min,
  max,
}: {
  text: string;
  min: number;
  max: number;
}): Set<number> | null {
  const values = new Set<number>();
  for (const part of text.split(',')) {
    const match = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
    if (isNil(match)) {
      return null;
    }
    const start = match[1] === '*' ? min : Number(match[1]);
    const stop =
      match[1] === '*'
        ? max
        : isNil(match[2])
        ? isNil(match[3])
          ? start
          : max
        : Number(match[2]);
    const step = isNil(match[3]) ? 1 : Number(match[3]);
    if (start < min || stop > max || start > stop || step < 1) {
      return null;
    }
    for (let value = start; value <= stop; value += step) {
      values.add(value);
    }
  }
  return values;
}

function dayMatches({ fields, at }: { fields: CronFields; at: Date }): boolean {
  if (!fields.month.has(at.getUTCMonth() + 1)) {
    return false;
  }
  const dayOk = fields.day.has(at.getUTCDate());
  const weekdayOk = fields.weekday.has(at.getUTCDay());
  if (fields.anyDay || fields.anyWeekday) {
    return dayOk && weekdayOk;
  }
  return dayOk || weekdayOk;
}

function offsetMinutes({ timeZone, at }: { timeZone: string; at: Date }) {
  const { data: name } = tryCatchSync(
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'longOffset',
      })
        .formatToParts(at)
        .find((part) => part.type === 'timeZoneName')?.value,
  );
  const match = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name ?? '');
  if (isNil(match)) {
    return 0;
  }
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

export const nextRunUtils = {
  nextRunAt,
};

const SCHEDULE_PIECE_NAME = '@activepieces/piece-schedule';
const SEARCH_DAYS = 32;
const DAY_MS = 24 * 60 * 60_000;

type CronFields = {
  minute: Set<number>;
  hour: Set<number>;
  day: Set<number>;
  month: Set<number>;
  weekday: Set<number>;
  anyDay: boolean;
  anyWeekday: boolean;
};
