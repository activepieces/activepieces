import { isNil, tryParseFriendlyPieceError } from '@activepieces/core-utils';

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

type ReadRunIdParams = {
  output: unknown;
  errorMessage: string | undefined;
};

export const subflowRunUtils = { readRunId };
