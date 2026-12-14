import { AgentTaskStatus, flowStructureUtil } from '@activepieces/shared';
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
  const [isBeingTested, testFailed, output] = useBuilderStateContext(
    (state) => [
      state.isStepBeingTested(stepName),
      state.failedTests[stepName] ?? false,
      state.outputSampleData[stepName],
    ],
  );

  const status = testStepUtils.getStepTestStatus({
    isValid: step?.valid === true,
    isBeingTested,
    lastTestDate: step?.settings?.sampleData?.lastTestDate,
    lastUpdatedDate: step?.lastUpdatedDate ?? '',
    lastTestFailed:
      testFailed || (isRunAgent(step) && isFailedAgentResult(output)),
  });
  return {
    status,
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
  status: StepTestStatus;
  isValid: boolean;
  isTestDue: boolean;
};
