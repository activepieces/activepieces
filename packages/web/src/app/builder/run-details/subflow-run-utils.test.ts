import { describe, expect, it } from 'vitest';

import { subflowRunUtils } from './subflow-run-utils';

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
