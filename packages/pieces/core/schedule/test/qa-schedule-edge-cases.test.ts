/// <reference types="vitest/globals" />

import { createMockPollingTriggerContext } from '@activepieces/pieces-framework';
import {
  assertCronDateCanOccur,
  validateHours,
  validateMonthDays,
  validateWeekDays,
} from '../src/lib/common';
import { everyHourTrigger } from '../src/lib/triggers/every-hour.trigger';

describe('QA schedule edge cases', () => {
  test('every hour run without saved timezone reports UTC', async () => {
    const ctx = createMockPollingTriggerContext({
      propsValue: { run_on_weekends: false },
    });
    expect(await everyHourTrigger.run(ctx)).toEqual([
      { cron_expression: '0 * * * 1-5', timezone: 'UTC' },
    ]);
  });

  test('every hour timezone prop is optional with UTC default', () => {
    const prop = everyHourTrigger.props.timezone;
    expect(prop.required).toBe(false);
    expect(prop.defaultValue).toBe('UTC');
  });

  test.each([
    '0 0 29 2 *',
    '0 0 31 1,2 *',
    '0 0 30 2 1',
    '0 0 30 FEB *',
    '0 0 30 */2 *',
    '0 0 L 2 *',
    '0 0 0 2 *',
    '0 0 30 0-2 *',
    '0 0 30 13 *',
    '0 0 30 2',
    '0 0 30 2 * 2026',
    '  0 0 31 3 *  ',
  ])('guard allows %s', (cron) => {
    expect(() => assertCronDateCanOccur(cron)).not.toThrow();
  });

  test.each(['0 0 31 2,4 *', '0 0 30 2 ?', '0 0 30,31 2 *', '  0 0 31 11 *  '])(
    'guard rejects %s',
    (cron) => {
      expect(() => assertCronDateCanOccur(cron)).toThrow('never fires');
    },
  );

  test.each([
    [validateHours, '23', 23],
    [validateHours, '24', 23],
    [validateHours, -1, 0],
    [validateHours, '1.5', 0],
    [validateHours, '', 0],
    [validateHours, 'abc', 0],
    [validateHours, undefined, 0],
    [validateWeekDays, '7', 0],
    [validateWeekDays, 8, 6],
    [validateWeekDays, -3, 0],
    [validateWeekDays, null, 0],
    [validateMonthDays, '31', 31],
    [validateMonthDays, 32, 31],
    [validateMonthDays, -5, 1],
    [validateMonthDays, 'x', 1],
  ] as const)('%o(%o) -> %o', (fn, input, expected) => {
    expect(fn(input)).toBe(expected);
  });
});
