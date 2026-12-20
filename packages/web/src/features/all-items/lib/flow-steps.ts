import {
  FlowActionType,
  FlowTriggerType,
  flowStructureUtil,
} from '@activepieces/shared';

function isPieceStep(
  step: ReturnType<typeof flowStructureUtil.getAllSteps>[number] | undefined,
): step is Extract<
  ReturnType<typeof flowStructureUtil.getAllSteps>[number],
  { type: FlowActionType.PIECE | FlowTriggerType.PIECE }
> {
  return (
    step?.type === FlowActionType.PIECE || step?.type === FlowTriggerType.PIECE
  );
}

export const flowStepUtils = { isPieceStep };
