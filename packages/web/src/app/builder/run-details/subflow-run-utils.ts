import { isNil, tryParseFriendlyPieceError } from '@activepieces/core-utils';
import { FlowRun, isFlowRunStateTerminal } from '@activepieces/shared';

function readRunId({ output, errorMessage }: ReadRunIdParams): string | null {
  return (
    runIdOf(output) ??
    runIdOf(tryParseFriendlyPieceError(errorMessage)?.responseBody)
  );
}

function runIdOf(value: unknown): string | null {
  if (typeof value !== 'object' || isNil(value) || !('runId' in value)) {
    return null;
  }
  return typeof value.runId === 'string' ? value.runId : null;
}

function shouldCheckAgain({
  run,
  failedChecks,
}: ShouldCheckAgainParams): boolean {
  if (isNil(run)) {
    return failedChecks < MAX_FAILED_CHECKS;
  }
  return !isFlowRunStateTerminal({
    status: run.status,
    ignoreInternalError: false,
  });
}

const MAX_FAILED_CHECKS = 12;

type ShouldCheckAgainParams = {
  run: FlowRun | undefined;
  failedChecks: number;
};

type ReadRunIdParams = {
  output: unknown;
  errorMessage: string | undefined;
};

export const subflowRunUtils = { readRunId, shouldCheckAgain };
