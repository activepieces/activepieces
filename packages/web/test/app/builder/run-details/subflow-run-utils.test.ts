import {
  FlowAction,
  FlowActionType,
  FlowRun,
  FlowRunStatus,
  RunEnvironment,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { subflowRunUtils } from '@/app/builder/run-details/subflow-run-utils';

describe('subflowRunUtils.isSubflowFailure', () => {
  const failedSubflowError = JSON.stringify({
    __apErrorVersion: 1,
    message: 'Customer not found',
    responseBody: { status: 'error', data: {}, runId: 'subflow_run' },
  });

  it('is true for a Call Flow step whose error names the subflow run', () => {
    expect(
      subflowRunUtils.isSubflowFailure({
        step: pieceStep({
          pieceName: '@activepieces/piece-subflows',
          actionName: 'callFlow',
        }),
        errorMessage: failedSubflowError,
      }),
    ).toBe(true);
  });

  it('is false for a Call Flow step that failed before the subflow ran', () => {
    expect(
      subflowRunUtils.isSubflowFailure({
        step: pieceStep({
          pieceName: '@activepieces/piece-subflows',
          actionName: 'callFlow',
        }),
        errorMessage: JSON.stringify({
          __apErrorVersion: 1,
          message: 'Flow not found',
        }),
      }),
    ).toBe(false);
  });

  it('is false for another step whose error has a run id', () => {
    expect(
      subflowRunUtils.isSubflowFailure({
        step: pieceStep({
          pieceName: '@activepieces/piece-http',
          actionName: 'send_request',
        }),
        errorMessage: failedSubflowError,
      }),
    ).toBe(false);
  });
});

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

function pieceStep({
  pieceName,
  actionName,
}: {
  pieceName: string;
  actionName: string;
}): FlowAction {
  return {
    name: 'step_1',
    displayName: 'Step',
    valid: true,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    type: FlowActionType.PIECE,
    settings: {
      pieceName,
      pieceVersion: '0.1.0',
      actionName,
      input: {},
      propertySettings: {},
    },
  };
}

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
