import { FlowRunStatus } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import {
  bulkRunsFilter,
  bulkSelectionCount,
  onlyFailedStatuses,
} from '@/features/flow-runs/components/runs-table/bulk-runs-filter';

describe('bulkRunsFilter', () => {
  it('keeps every table filter when select all is on', () => {
    const searchParams = new URLSearchParams([
      ['flowRunIds', 'run-1'],
      ['flowRunIds', 'run-2'],
      ['status', 'FAILED'],
      ['flowId', 'flow-1'],
      ['createdAfter', '2026-01-01T00:00:00.000Z'],
      ['createdBefore', '2026-02-01T00:00:00.000Z'],
      ['failedStepName', 'step_1'],
      ['failedStepMessage', 'timeout'],
    ]);

    expect(
      bulkRunsFilter({
        searchParams,
        selectedAll: true,
        selectedRunIds: ['run-1'],
        excludedRunIds: new Set(['run-2']),
      }),
    ).toEqual({
      flowRunIds: ['run-1', 'run-2'],
      excludeFlowRunIds: ['run-2'],
      status: ['FAILED'],
      flowId: ['flow-1'],
      createdAfter: '2026-01-01T00:00:00.000Z',
      createdBefore: '2026-02-01T00:00:00.000Z',
      failedStepName: 'step_1',
      failedStepMessage: 'timeout',
      includeArchived: false,
    });
  });

  it.each([
    { selectedAll: true, params: '', expected: undefined },
    { selectedAll: false, params: 'flowRunIds=run-9', expected: ['run-1'] },
  ])(
    'targets $expected when selectedAll is $selectedAll',
    ({ selectedAll, params, expected }) => {
      expect(
        bulkRunsFilter({
          searchParams: new URLSearchParams(params),
          selectedAll,
          selectedRunIds: ['run-1'],
          excludedRunIds: new Set(),
        }).flowRunIds,
      ).toEqual(expected);
    },
  );

  it('keeps archived runs in scope when the table shows them', () => {
    expect(
      bulkRunsFilter({
        searchParams: new URLSearchParams('archivedAt=true'),
        selectedAll: true,
        selectedRunIds: [],
        excludedRunIds: new Set(),
      }).includeArchived,
    ).toBe(true);
  });
});

describe('bulkSelectionCount', () => {
  it.each([
    {
      params: 'flowRunIds=a&flowRunIds=b&flowRunIds=c',
      isOnlyPage: true,
      expected: 1,
    },
    {
      params: 'flowRunIds=a&flowRunIds=b&flowRunIds=c',
      isOnlyPage: false,
      expected: null,
    },
    { params: 'status=FAILED', isOnlyPage: true, expected: null },
  ])(
    'counts $params (only page: $isOnlyPage) as $expected',
    ({ params, isOnlyPage, expected }) => {
      expect(
        bulkSelectionCount({
          searchParams: new URLSearchParams(params),
          selectedAll: true,
          selectedCount: 2,
          excludedCount: 1,
          page: { rowCount: 2, isOnlyPage },
        }),
      ).toBe(expected);
    },
  );
});

describe('onlyFailedStatuses', () => {
  it('drops statuses a failed-step retry cannot touch', () => {
    expect(
      onlyFailedStatuses([FlowRunStatus.FAILED, FlowRunStatus.SUCCEEDED]),
    ).toEqual([FlowRunStatus.FAILED]);
  });
});
