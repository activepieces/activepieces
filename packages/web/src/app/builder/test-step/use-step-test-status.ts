import { isNil } from '@activepieces/core-utils';
import { flowStructureUtil } from '@activepieces/shared';

import { StepNodeBadgeStatus } from '@/lib/statuses';

import { useBuilderStateContext } from '../builder-hooks';

export const useStepTestStatus = (stepName: string): StepTestStatus => {
  const [isStepValid, isBeingTested, hasError, lastTestDate, lastUpdatedDate] =
    useBuilderStateContext((state) => {
      const step = flowStructureUtil.getStep(
        stepName,
        state.flowVersion.trigger,
      );
      return [
        !!step?.valid,
        state.isStepBeingTested(stepName),
        !isNil(state.errorLogs[stepName]),
        step?.settings?.sampleData?.lastTestDate,
        step?.lastUpdatedDate ?? '',
      ];
    });

  if (!isStepValid) return StepNodeBadgeStatus.INVALID;
  if (isBeingTested) return StepNodeBadgeStatus.TESTING;
  if (isNil(lastTestDate)) return StepNodeBadgeStatus.UNTESTED;
  if (lastUpdatedDate > lastTestDate) return StepNodeBadgeStatus.NEEDS_TEST;
  if (hasError) return StepNodeBadgeStatus.FAILED;
  return StepNodeBadgeStatus.TESTED;
};

export const isStepTestDue = (status: StepTestStatus) =>
  TEST_DUE_STATUSES.includes(status);

const TEST_DUE_STATUSES: StepTestStatus[] = [
  StepNodeBadgeStatus.INVALID,
  StepNodeBadgeStatus.UNTESTED,
  StepNodeBadgeStatus.NEEDS_TEST,
  StepNodeBadgeStatus.FAILED,
];

export type StepTestStatus = Exclude<
  StepNodeBadgeStatus,
  StepNodeBadgeStatus.SKIPPED
>;
