import { isNil, Permission } from '@activepieces/core-utils';
import {
  FlowTriggerType,
  FlowVersionState,
  StepOutputStatus,
  flowStructureUtil,
} from '@activepieces/shared';
import { t } from 'i18next';
import React, { useMemo } from 'react';

import { InvalidStepIcon } from '@/components/custom/alert-icon';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';
import { StepStatusIcon, flowRunUtils } from '@/features/flow-runs';
import { pieceSelectorUtils } from '@/features/pieces';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { StepNodeBadgeStatus } from '@/lib/statuses';

import { useBuilderStateContext } from '../../../builder-hooks';
import { flowScreenshotUtils } from '../../utils/flow-screenshot-utils';

import { StepNodeBadgeContainer } from './step-node-badge-container';

const ApStepNodeStatusInDraft = ({ stepName }: { stepName: string }) => {
  const [
    run,
    isBeingTested,
    hasError,
    lastTestDate,
    lastUpdatedDate,
    stepType,
    isInDraft,
    isStepValid,
    isManualTrigger,
    isSkipped,
  ] = useBuilderStateContext((state) => {
    const step = flowStructureUtil.getStep(stepName, state.flowVersion.trigger);
    const isManualTrigger =
      step?.type === FlowTriggerType.PIECE &&
      pieceSelectorUtils.isManualTrigger({
        pieceName: step?.settings.pieceName,
        triggerName: step?.settings.triggerName ?? '',
      });
    return [
      state.run,
      state.isStepBeingTested(stepName),
      !isNil(state.errorLogs[stepName]),
      step?.settings?.sampleData?.lastTestDate as string | undefined,
      step?.lastUpdatedDate ?? '',
      step?.type,
      state.flowVersion.state === FlowVersionState.DRAFT,
      !!step?.valid,
      isManualTrigger,
      flowStructureUtil.isSkipped({
        stepName,
        trigger: state.flowVersion.trigger,
      }),
    ];
  });
  const canEditFlow = useAuthorization().checkAccess(Permission.WRITE_FLOW);

  const draftStatusConfig: Record<
    BadgeStepStatus,
    {
      text: string;
      icon: React.ReactNode;
    }
  > = {
    [StepNodeBadgeStatus.INVALID]: {
      text: t('Incomplete'),
      icon: <InvalidStepIcon className="size-3" />,
    },
    [StepNodeBadgeStatus.TESTING]: {
      text: t('Testing...'),
      icon: (
        <StepStatusIcon
          status={StepOutputStatus.RUNNING}
          size="3"
          hideTooltip={true}
        />
      ),
    },
    [StepNodeBadgeStatus.FAILED]: {
      text: t('Failed'),
      icon: (
        <StepStatusIcon
          status={StepOutputStatus.FAILED}
          size="3"
          hideTooltip={true}
        />
      ),
    },
  };
  const status: DraftStepStatus = useMemo(() => {
    if (!isStepValid) return StepNodeBadgeStatus.INVALID;
    if (isBeingTested) return StepNodeBadgeStatus.TESTING;

    if (isNil(lastTestDate)) {
      return StepNodeBadgeStatus.UNTESTED;
    }
    if (lastUpdatedDate > lastTestDate) {
      return StepNodeBadgeStatus.NEEDS_TEST;
    }
    if (hasError) return StepNodeBadgeStatus.FAILED;

    return StepNodeBadgeStatus.TESTED;
  }, [isStepValid, isBeingTested, hasError, lastTestDate, lastUpdatedDate]);

  const hasRun = !isNil(run);
  const shouldShowDraftStatusBadge =
    isInDraft &&
    !hasRun &&
    canEditFlow &&
    stepType !== FlowTriggerType.EMPTY &&
    !isManualTrigger &&
    !isSkipped;

  if (!shouldShowDraftStatusBadge) {
    return null;
  }

  if (
    status === StepNodeBadgeStatus.UNTESTED ||
    status === StepNodeBadgeStatus.NEEDS_TEST
  ) {
    const tooltip =
      status === StepNodeBadgeStatus.UNTESTED
        ? t('This step has not been tested yet')
        : t('This step has been updated since the last test');
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            {...{
              [flowScreenshotUtils.SCREENSHOT_EXCLUDE_ATTRIBUTE]: 'ignore-me',
            }}
            role="img"
            aria-label={tooltip}
            data-testid="step-untested-marker"
            className="absolute right-2 top-2 z-10 size-1.5 rounded-full bg-gray-9"
          />
        </TooltipTrigger>
        <TooltipContent>{tooltip}</TooltipContent>
      </Tooltip>
    );
  }
  if (status === StepNodeBadgeStatus.TESTED) {
    return null;
  }
  const config = draftStatusConfig[status];
  const badgeClassName = flowRunUtils.getStatusContainerClassName({
    status:
      status === StepNodeBadgeStatus.TESTING
        ? StepOutputStatus.RUNNING
        : status,
    withPaddingAndAnimation: true,
  });

  return (
    <StepNodeBadgeContainer>
      <div className={badgeClassName}>
        {config.icon}
        <div>{config.text}</div>
      </div>
    </StepNodeBadgeContainer>
  );
};

ApStepNodeStatusInDraft.displayName = 'ApStepNodeStatusInDraft';
export { ApStepNodeStatusInDraft };

type DraftStepStatus = Exclude<
  StepNodeBadgeStatus,
  StepNodeBadgeStatus.SKIPPED
>;
type BadgeStepStatus =
  | StepNodeBadgeStatus.INVALID
  | StepNodeBadgeStatus.TESTING
  | StepNodeBadgeStatus.FAILED;
