import {
  FlowRun,
  FlowRunStatus,
  RunEnvironment,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { subflowRunUtils } from '@/app/builder/run-details/subflow-run-utils';

describe('subflowRunUtils.readRunId', () => {
  it('reads the run id from the step output', () => {
    expect(
      subflowRunUtils.readRunId({
        output: { status: 'success', data: {}, runId: 'run_from_output' },
        errorMessage: undefined,
      }),
    ).toBe('run_from_output');
  });

  it('reads the run id from the response body of a failed step', () => {
    const errorMessage = JSON.stringify({
      __apErrorVersion: 1,
      message: 'Customer not found',
      responseBody: { status: 'error', data: {}, runId: 'run_from_error' },
    });

    expect(subflowRunUtils.readRunId({ output: undefined, errorMessage })).toBe(
      'run_from_error',
    );
  });

  it('returns null when neither carries a run id', () => {
    expect(
      subflowRunUtils.readRunId({
        output: {},
        errorMessage: JSON.stringify({ __apErrorVersion: 1, message: 'x' }),
      }),
    ).toBeNull();
    expect(
      subflowRunUtils.readRunId({ output: 'text', errorMessage: 'not json' }),
    ).toBeNull();
  });
});

describe('subflowRunUtils.shouldCheckAgain', () => {
  it('keeps checking for a missing run for a limited number of checks', () => {
    expect(
      subflowRunUtils.shouldCheckAgain({ run: undefined, failedChecks: 11 }),
    ).toBe(true);
    expect(
      subflowRunUtils.shouldCheckAgain({ run: undefined, failedChecks: 12 }),
    ).toBe(false);
  });

  it('checks a run until it ends', () => {
    expect(
      subflowRunUtils.shouldCheckAgain({
        run: flowRun({ status: FlowRunStatus.PAUSED }),
        failedChecks: 0,
      }),
    ).toBe(true);
    expect(
      subflowRunUtils.shouldCheckAgain({
        run: flowRun({ status: FlowRunStatus.SUCCEEDED }),
        failedChecks: 0,
      }),
    ).toBe(false);
  });
});

function flowRun({ status }: { status: FlowRunStatus }): FlowRun {
  return {
    id: 'run-1',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    projectId: 'project-1',
    flowId: 'flow-1',
    flowVersionId: 'version-1',
    failParentOnFailure: false,
    logsFileId: null,
    status,
    environment: RunEnvironment.PRODUCTION,
    steps: {},
    tags: [],
    archivedAt: null,
  };
}
