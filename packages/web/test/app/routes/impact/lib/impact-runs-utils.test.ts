import { describe, expect, it } from 'vitest';

import { impactRunsUtils } from '@/app/routes/impact/lib/impact-runs-utils';

const runs = [
  { day: '2026-12-17T00:00:00.000Z', flowId: 'flow-a', runs: 2 },
  { day: '2026-12-16T00:00:00.000Z', flowId: 'flow-a', runs: 6 },
  { day: '2026-12-16T00:00:00.000Z', flowId: 'flow-b', runs: 5 },
];

describe('impactRunsUtils.sumRunsByDay', () => {
  it('adds up the runs of every flow per day and sorts by date', () => {
    expect(impactRunsUtils.sumRunsByDay(runs)).toEqual([
      { day: '2026-12-16T00:00:00.000Z', total: 11 },
      { day: '2026-12-17T00:00:00.000Z', total: 2 },
    ]);
  });
});

describe('impactRunsUtils.sumTimeSavedByDay', () => {
  it('adds up the time saved of every flow per day', () => {
    expect(
      impactRunsUtils.sumTimeSavedByDay({
        runs,
        flows: [
          { flowId: 'flow-a', timeSavedPerRun: 10 },
          { flowId: 'flow-b', timeSavedPerRun: 2 },
        ],
      }),
    ).toEqual([
      { day: '2026-12-16T00:00:00.000Z', total: 70 },
      { day: '2026-12-17T00:00:00.000Z', total: 20 },
    ]);
  });

  it('counts a flow without a time saved estimate as zero', () => {
    expect(
      impactRunsUtils.sumTimeSavedByDay({
        runs,
        flows: [{ flowId: 'flow-a', timeSavedPerRun: null }],
      }),
    ).toEqual([
      { day: '2026-12-16T00:00:00.000Z', total: 0 },
      { day: '2026-12-17T00:00:00.000Z', total: 0 },
    ]);
  });
});
