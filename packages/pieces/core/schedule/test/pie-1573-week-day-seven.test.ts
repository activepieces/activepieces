/// <reference types="vitest/globals" />

import { createMockPollingTriggerContext } from '@activepieces/pieces-framework';
import { everyWeekTrigger } from '../src/lib/triggers/every-week.trigger';
import { everyMonthTrigger } from '../src/lib/triggers/every-month.trigger';
import { everyDayTrigger } from '../src/lib/triggers/every-day.trigger';

async function scheduleOf({
  trigger,
  propsValue,
}: {
  trigger: typeof everyWeekTrigger | typeof everyMonthTrigger | typeof everyDayTrigger;
  propsValue: Record<string, unknown>;
}) {
  const schedules: unknown[] = [];
  const ctx = createMockPollingTriggerContext({
    propsValue,
    onSetSchedule: (schedule) => schedules.push(schedule),
  });
  await trigger.onEnable(ctx);
  return schedules;
}

describe('PIE-1573 every week day 7 is Sunday', () => {
  test('7 maps to Sunday (0), not Saturday', async () => {
    expect(
      await scheduleOf({
        trigger: everyWeekTrigger,
        propsValue: { day_of_the_week: 7, hour_of_the_day: 9, timezone: 'UTC' },
      }),
    ).toEqual([{ cronExpression: '0 9 * * 0', timezone: 'UTC' }]);
  });

  test('numeric strings from agents are honoured', async () => {
    expect(
      await scheduleOf({
        trigger: everyWeekTrigger,
        propsValue: { day_of_the_week: '3', hour_of_the_day: '9', timezone: 'UTC' },
      }),
    ).toEqual([{ cronExpression: '0 9 * * 3', timezone: 'UTC' }]);
    expect(
      await scheduleOf({
        trigger: everyDayTrigger,
        propsValue: { hour_of_the_day: '14', timezone: 'UTC', run_on_weekends: true },
      }),
    ).toEqual([{ cronExpression: '0 14 * * *', timezone: 'UTC' }]);
  });

  test('every month never schedules day 0', async () => {
    expect(
      await scheduleOf({
        trigger: everyMonthTrigger,
        propsValue: { day_of_the_month: 0, hour_of_the_day: 0, timezone: 'UTC' },
      }),
    ).toEqual([{ cronExpression: '0 0 1 * *', timezone: 'UTC' }]);
    expect(
      await scheduleOf({
        trigger: everyMonthTrigger,
        propsValue: { day_of_the_month: '15', hour_of_the_day: 0, timezone: 'UTC' },
      }),
    ).toEqual([{ cronExpression: '0 0 15 * *', timezone: 'UTC' }]);
  });
});
