import { describe, expect, it } from 'vitest';

import { tableDateValueUtils } from '@/features/tables/utils/date-value';

describe('tableDateValueUtils', () => {
  it('saves a picked day as a date-only value', () => {
    expect(tableDateValueUtils.toCellValue(new Date(2026, 11, 16))).toBe(
      '2026-12-16',
    );
  });

  it('parses a date-only value as the same local day in any time zone', () => {
    const parsed = tableDateValueUtils.parseCellValue('2026-12-16');
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(16);
  });

  it('round-trips a date-only value without shifting the day', () => {
    const parsed = tableDateValueUtils.parseCellValue('2026-12-20');
    expect(parsed && tableDateValueUtils.toCellValue(parsed)).toBe(
      '2026-12-20',
    );
  });

  it('keeps the previous behaviour for legacy ISO timestamps', () => {
    const parsed = tableDateValueUtils.parseCellValue(
      '2026-12-15T23:00:00.000Z',
    );
    expect(parsed?.getTime()).toBe(
      new Date('2026-12-15T23:00:00.000Z').getTime(),
    );
  });

  it('rejects empty, invalid and overflowing dates', () => {
    expect(tableDateValueUtils.parseCellValue('')).toBeUndefined();
    expect(tableDateValueUtils.parseCellValue('not-a-date')).toBeUndefined();
    expect(tableDateValueUtils.parseCellValue('2026-02-31')).toBeUndefined();
  });
});
