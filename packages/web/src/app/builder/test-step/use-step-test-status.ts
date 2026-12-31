import { isNil } from '@activepieces/core-utils';
import { AgentTaskStatus, Step, flowStructureUtil } from '@activepieces/shared';
import { useMemo } from 'react';

import { StepNodeBadgeStatus } from '@/lib/statuses';

import { useBuilderStateContext } from '../builder-hooks';

import { isRunAgent } from './agent-test-step';
import { StepTestStatus, testStepUtils } from './utils/test-step-utils';

export const useStepTestStatus = (stepName: string): StepTestState => {
  const trigger = useBuilderStateContext((state) => state.flowVersion.trigger);
  const step = useMemo(
    () => flowStructureUtil.getStep(stepName, trigger),
    [stepName, trigger],
  );
  const [isBeingTested, hasErrorLog, output] = useBuilderStateContext(
    (state) => [
      state.isStepBeingTested(stepName),
      !isNil(state.errorLogs[stepName]),
      state.outputSampleData[stepName],
    ],
  );

  const hasFailed =
    hasErrorLog || (isRunAgent(step) && isFailedAgentResult(output));
  const status = testStepUtils.getStepTestStatus({
    isValid: step?.valid === true,
    isBeingTested,
    lastTestDate: step?.settings?.sampleData?.lastTestDate,
    lastUpdatedDate: step?.lastUpdatedDate ?? '',
    lastTestFailed: hasFailed,
  });
  return {
    step,
    status,
    hasFailed,
    isValid: status !== StepNodeBadgeStatus.INVALID,
    isTestDue: testStepUtils.isStepTestDue(status),
  };
};

function isFailedAgentResult(output: unknown): boolean {
  return (
    typeof output === 'object' &&
    output !== null &&
    'status' in output &&
    output.status === AgentTaskStatus.FAILED
  );
}

type StepTestState = {
  step: Step | undefined;
  status: StepTestStatus;
  hasFailed: boolean;
  isValid: boolean;
  isTestDue: boolean;
};
