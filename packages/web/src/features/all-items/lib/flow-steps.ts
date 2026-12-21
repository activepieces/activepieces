import {
  FlowActionType,
  FlowTriggerType,
  flowStructureUtil,
} from '@activepieces/shared';

import { extractPieceNamesAndCoreMetadata } from '@/features/pieces';

function isPieceStep(step: FlowStep | undefined): step is PieceStep {
  return (
    step?.type === FlowActionType.PIECE || step?.type === FlowTriggerType.PIECE
  );
}

function coreLogoUrl(step: FlowStep): string | undefined {
  return extractPieceNamesAndCoreMetadata([step], false).coreMetadata[0]
    ?.logoUrl;
}

export const flowStepUtils = { isPieceStep, coreLogoUrl };

type FlowStep = ReturnType<typeof flowStructureUtil.getAllSteps>[number];
type PieceStep = Extract<
  FlowStep,
  { type: FlowActionType.PIECE | FlowTriggerType.PIECE }
>;
