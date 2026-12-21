import { isNil, tryParseFriendlyPieceError } from '@activepieces/core-utils';
import {
  FlowAction,
  FlowActionType,
  FlowRun,
  FlowTrigger,
  isFlowRunStateTerminal,
} from '@activepieces/shared';

function readRunId({ output, errorMessage }: ReadRunIdParams): string | null {
  return runIdOf(output) ?? runIdOfError(errorMessage);
}

function isCallFlowStep(step: FlowAction | FlowTrigger): boolean {
  return (
    step.type === FlowActionType.PIECE &&
    step.settings.pieceName === SUBFLOWS_PIECE_NAME &&
    step.settings.actionName === CALL_FLOW_ACTION_NAME
  );
}

function isSubflowFailure({
  step,
  errorMessage,
}: IsSubflowFailureParams): boolean {
  return isCallFlowStep(step) && !isNil(runIdOfError(errorMessage));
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

function runIdOfError(errorMessage: string | undefined): string | null {
  return runIdOf(tryParseFriendlyPieceError(errorMessage)?.responseBody);
}

function runIdOf(value: unknown): string | null {
  if (typeof value !== 'object' || isNil(value) || !('runId' in value)) {
    return null;
  }
  return typeof value.runId === 'string' ? value.runId : null;
}

const MAX_FAILED_CHECKS = 12;
const SUBFLOWS_PIECE_NAME = '@activepieces/piece-subflows';
const CALL_FLOW_ACTION_NAME = 'callFlow';

type ShouldCheckAgainParams = {
  run: FlowRun | undefined;
  failedChecks: number;
};

type ReadRunIdParams = {
  output: unknown;
  errorMessage: string | undefined;
};

type IsSubflowFailureParams = {
  step: FlowAction | FlowTrigger;
  errorMessage: string | undefined;
};

export const subflowRunUtils = {
  readRunId,
  isCallFlowStep,
  isSubflowFailure,
  shouldCheckAgain,
};
