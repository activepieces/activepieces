/// <reference types="vitest/globals" />

import { createMockPollingTriggerContext } from '@activepieces/pieces-framework';
import { cronExpressionTrigger } from '../src/lib/triggers/cron-expression.trigger';

async function enable({ cronExpression }: { cronExpression: string }) {
  const schedules: unknown[] = [];
  const ctx = createMockPollingTriggerContext({
    propsValue: { cronExpression, timezone: 'UTC' },
    onSetSchedule: (schedule) => schedules.push(schedule),
  });
  await cronExpressionTrigger.onEnable(ctx);
  return schedules;
}

describe('PIE-1579 impossible cron dates', () => {
  test.each(['0 0 30 2 *', '0 0 31 4,6,9,11 *', '0 0 30-31 2 *'])(
    'rejects %s with a clear message',
    async (cronExpression) => {
      await expect(enable({ cronExpression })).rejects.toThrow(cronExpression);
    },
  );

  test.each([
    '0 0 29 2 *',
    '0 0 31 1-3 *',
    '0 0 30 2 1',
    '0/5 * * * *',
    '0 0 */2 2 *',
    '0 9 * * 1-5',
  ])('accepts %s', async (cronExpression) => {
    expect(await enable({ cronExpression })).toEqual([
      { cronExpression, timezone: 'UTC' },
    ]);
  });
});
