/// <reference types="vitest/globals" />

import { createMockPollingTriggerContext } from '@activepieces/pieces-framework';
import { everyHourTrigger } from '../src/lib/triggers/every-hour.trigger';

describe('PIE-1561 every hour timezone', () => {
  test('weekday-only schedule uses the chosen timezone', async () => {
    const schedules: unknown[] = [];
    const ctx = createMockPollingTriggerContext({
      propsValue: { run_on_weekends: false, timezone: 'Asia/Tokyo' },
      onSetSchedule: (schedule) => schedules.push(schedule),
    });
    await everyHourTrigger.onEnable(ctx);
    expect(schedules).toEqual([
      { cronExpression: '0 * * * 1-5', timezone: 'Asia/Tokyo' },
    ]);
  });

  test('run output reports the chosen timezone', async () => {
    const ctx = createMockPollingTriggerContext({
      propsValue: { run_on_weekends: true, timezone: 'Asia/Tokyo' },
    });
    const result = await everyHourTrigger.run(ctx);
    expect(result).toEqual([
      { cron_expression: '0 * * * *', timezone: 'Asia/Tokyo' },
    ]);
  });

  test('defaults to UTC when no timezone is saved', async () => {
    const schedules: unknown[] = [];
    const ctx = createMockPollingTriggerContext({
      propsValue: { run_on_weekends: false },
      onSetSchedule: (schedule) => schedules.push(schedule),
    });
    await everyHourTrigger.onEnable(ctx);
    expect(schedules).toEqual([
      { cronExpression: '0 * * * 1-5', timezone: 'UTC' },
    ]);
  });
});
