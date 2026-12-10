import { ApId } from '@activepieces/core-utils';
import { BuildPlanStep } from '@activepieces/shared';

export function stepFlowId({
  step,
}: {
  step: BuildPlanStep;
}): string | undefined {
  if (step.flowId) return step.flowId;
  return !step.flowName && ApId.safeParse(step.id).success
    ? step.id
    : undefined;
}
