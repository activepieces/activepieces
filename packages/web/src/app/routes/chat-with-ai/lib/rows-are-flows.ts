import { BuildPlanEvent } from '@activepieces/shared';

export function rowsAreFlows({ build }: { build: BuildPlanEvent }): boolean {
  const { flowId, steps } = build;
  if (steps.some((step) => !!step.flowName)) return true;
  if (!flowId || steps.length === 0) return false;
  return !steps.every((step) => step.id.startsWith(`${flowId}:`));
}
