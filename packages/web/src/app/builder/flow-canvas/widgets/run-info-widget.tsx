import {
  ApFlagId,
  FlowRunStatus,
  isFailedState,
  isFlowRunStateTerminal,
  StepOutputStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowRight, Info, Magnet } from 'lucide-react';
import { useMemo } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import { flowRunUtils } from '@/features/flow-runs';
import {
  isTimelineEmpty,
  TimelineBar,
} from '@/features/flow-runs/components/timeline-bar';
import { flagsHooks } from '@/hooks/flags-hooks';
import { formatUtils } from '@/lib/format-utils';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

import { EditFlowOrViewDraftButton } from '../../builder-header/flow-status/view-draft-or-edit-flow-button';
import { useBuilderStateContext } from '../../builder-hooks';
import { flowCanvasHooks } from '../hooks';
import { flowCanvasConsts } from '../utils/consts';

import LargeWidgetWrapper from './large-widget-wrapper';

function getStatusText({
  status,
  timeout,
  memoryLimit,
  logSizeLimit,
}: {
  status: FlowRunStatus;
  timeout: number;
  memoryLimit: number;
  logSizeLimit: number;
}) {
  switch (status) {
    case FlowRunStatus.SUCCEEDED:
      return t('Run Succeeded');
    case FlowRunStatus.FAILED:
      return t('Run Failed');
    case FlowRunStatus.PAUSED:
      return t('Run Paused');
    case FlowRunStatus.QUOTA_EXCEEDED:
      return t(
        'This run stopped because your platform ran out of credits. It can be retried once credits are available.',
      );
    case FlowRunStatus.LOG_SIZE_EXCEEDED:
      return t(
        'Run failed due to output of steps exceeding the log size limit of {logSizeLimit} MB',
        { logSizeLimit },
      );
    case FlowRunStatus.MEMORY_LIMIT_EXCEEDED:
      return t(
        'Run failed due to exceeding the memory limit of {memoryLimit} MB',
        {
          memoryLimit: Math.floor(memoryLimit / 1024),
        },
      );
    case FlowRunStatus.QUEUED:
      return t('Queued');
    case FlowRunStatus.RUNNING:
      return t('Running');
    case FlowRunStatus.TIMEOUT:
      return t('Run exceeded {timeout} seconds, try to optimize your steps.', {
        timeout,
      });
    case FlowRunStatus.INTERNAL_ERROR:
      return t('Run failed with an internal error, contact support.');
    case FlowRunStatus.CANCELED:
      return t('Run Cancelled');
  }
}

function getShortStatusText(status: FlowRunStatus): string {
  switch (status) {
    case FlowRunStatus.SUCCEEDED:
      return t('Succeeded');
    case FlowRunStatus.FAILED:
      return t('Failed');
    case FlowRunStatus.PAUSED:
      return t('Paused');
    case FlowRunStatus.QUEUED:
      return t('Queued');
    case FlowRunStatus.RUNNING:
      return t('Running');
    case FlowRunStatus.CANCELED:
      return t('Canceled');
    case FlowRunStatus.QUOTA_EXCEEDED:
      return t('Out of credits');
    case FlowRunStatus.TIMEOUT:
      return t('Timeout');
    case FlowRunStatus.INTERNAL_ERROR:
      return t('Internal Error');
    case FlowRunStatus.MEMORY_LIMIT_EXCEEDED:
      return t('Memory Limit Exceeded');
    case FlowRunStatus.LOG_SIZE_EXCEEDED:
      return t('Log Size Exceeded');
  }
}

const RunInfoWidget = () => {
  const run = useBuilderStateContext((state) => state.run);
  const { data: timeoutSeconds } = flagsHooks.useFlag<number>(
    ApFlagId.FLOW_RUN_TIME_SECONDS,
  );
  const { data: memoryLimit } = flagsHooks.useFlag<number>(
    ApFlagId.FLOW_RUN_MEMORY_LIMIT_KB,
  );
  const { data: logSizeLimit } = flagsHooks.useFlag<number>(
    ApFlagId.FLOW_RUN_LOG_SIZE_LIMIT_MB,
  );
  const failedIterations = useMemo(
    () =>
      run?.steps && !isFailedState(run.status)
        ? flowRunUtils.countFailedIterations(run.steps)
        : 0,
    [run],
  );
  if (!run) {
    return null;
  }
  const Icon = flowRunUtils.getStatusIcon(run.status);
  const isRunTerminal = isFlowRunStateTerminal({
    status: run.status,
    ignoreInternalError: false,
  });
  const statusText = getStatusText({
    status: run.status,
    timeout: timeoutSeconds ?? -1,
    memoryLimit: memoryLimit ?? -1,
    logSizeLimit: logSizeLimit ?? -1,
  });
  const shortStatusText = getShortStatusText(run.status);
  const details = isRunTerminal ? runTimes(run) : '';
  const fullText = details ? `${statusText} - ${details}` : statusText;
  return (
    <LargeWidgetWrapper
      containerClassName={cn(
        'flex-nowrap text-xs leading-tight rounded-md bg-gray-1 border border-gray-6',
        statusColors.of(run.status).text,
      )}
      key={run.id + run.status}
    >
      <div className="@container/run-bar w-full min-w-0">
        <div className="flex min-w-0 items-center justify-between gap-2 @max-[14rem]/run-bar:flex-col @max-[14rem]/run-bar:items-start @max-[14rem]/run-bar:gap-1">
          <div className="flex max-w-full min-w-0 items-center overflow-hidden text-sm @max-[14rem]/run-bar:flex-wrap">
            <div className="flex shrink-0 items-center @max-[14rem]/run-bar:w-full @max-[14rem]/run-bar:min-w-0">
              <Icon className="size-5 mr-2 shrink-0 @max-[14rem]/run-bar:mr-1.5" />
              <TextWithTooltip tooltipMessage={fullText}>
                <span className="shrink-0 font-medium text-gray-12 @max-[14rem]/run-bar:min-w-0 @max-[14rem]/run-bar:shrink @max-[14rem]/run-bar:whitespace-normal">
                  <span className="@max-[14rem]/run-bar:hidden">
                    {statusText}
                  </span>
                  <span
                    title={fullText}
                    className="hidden @max-[14rem]/run-bar:inline"
                  >
                    {shortStatusText}
                  </span>
                </span>
              </TextWithTooltip>
            </div>
            {failedIterations > 0 && (
              <>
                <span
                  aria-hidden
                  className="shrink-0 px-1.5 text-gray-11 @max-[14rem]/run-bar:hidden"
                >
                  ·
                </span>
                <FailedIterationsButton count={failedIterations} />
              </>
            )}
            {details && (
              <TextWithTooltip tooltipMessage={fullText}>
                <span className="min-w-0 flex-1 text-gray-12 @max-[14rem]/run-bar:hidden">
                  {`\u00a0- ${details}`}
                </span>
              </TextWithTooltip>
            )}
            {isRunTerminal && !isTimelineEmpty(run.timeline) && (
              <HoverCard openDelay={200} closeDelay={100}>
                <HoverCardTrigger className="ml-1 inline-flex cursor-default items-center @max-[14rem]/run-bar:hidden">
                  <Info className="size-4 text-gray-11" />
                </HoverCardTrigger>
                <HoverCardContent className="w-[28rem] p-3">
                  <TimelineBar timeline={run.timeline} />
                </HoverCardContent>
              </HoverCard>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 @max-[14rem]/run-bar:max-w-full @max-[14rem]/run-bar:flex-wrap @max-[14rem]/run-bar:gap-1">
            <ResumeLiveFollowButton isRunTerminal={isRunTerminal} />
            {run.failedStep && (
              <JumpToFailedStepButton failedStepName={run.failedStep.name} />
            )}
            <EditFlowOrViewDraftButton
              onCanvas={false}
            ></EditFlowOrViewDraftButton>
          </div>
        </div>
      </div>
    </LargeWidgetWrapper>
  );
};
RunInfoWidget.displayName = 'RunInfoWidget';
export { RunInfoWidget };

function runTimes(run: {
  startTime?: string | null;
  finishTime?: string | null;
}): string {
  if (!run.startTime) return '';
  const started = `${t('Started')}: ${formatUtils.formatDateWithTime(
    new Date(run.startTime),
    true,
  )}`;
  if (!run.finishTime) return started;
  const took = `${t('Took')}: ${formatUtils.formatDuration(
    new Date(run.finishTime).getTime() - new Date(run.startTime).getTime(),
  )}`;
  return `${started}, ${took}`;
}

const ResumeLiveFollowButton = ({
  isRunTerminal,
}: {
  isRunTerminal: boolean;
}) => {
  const [userManuallySelectedStepDuringRun, resumeLiveFollow] =
    useBuilderStateContext((state) => [
      state.userManuallySelectedStepDuringRun,
      state.resumeLiveFollow,
    ]);
  if (isRunTerminal || !userManuallySelectedStepDuringRun) {
    return null;
  }
  return (
    <Button variant="ghost" size="sm" onClick={resumeLiveFollow}>
      <Magnet className="size-4" />
      <span className="@max-[14rem]/run-bar:hidden">
        {t('Follow run updates')}
      </span>
      <span className="hidden @max-[14rem]/run-bar:inline">{t('Follow')}</span>
    </Button>
  );
};

const FailedIterationsButton = ({ count }: { count: number }) => {
  const [run, setStepDataPanelOpen] = useBuilderStateContext((state) => [
    state.run,
    state.setStepDataPanelOpen,
  ]);
  const showFailure = flowCanvasHooks.useShowFailure();
  const handleClick = () => {
    const steps = run?.steps ?? {};
    const failure = flowRunUtils.findFirstIterationFailure(steps);
    if (!failure) {
      return;
    }
    showFailure({ failure, steps });
    setStepDataPanelOpen(true);
    flashStep(failure.stepName);
  };
  return (
    <button
      type="button"
      onClick={handleClick}
      data-test-panel-trigger
      className="min-w-[3ch] truncate rounded-sm text-danger-11 hover:underline focus-visible:outline-none focus-visible:ring-[1.5px] focus-visible:ring-inset focus-visible:ring-accent-9"
    >
      <span className="@max-[14rem]/run-bar:hidden">
        {t(
          '{count, plural, =1 {1 iteration failed} other {# iterations failed}}',
          { count },
        )}
      </span>
      <span className="hidden @max-[14rem]/run-bar:inline">
        {t('{count} failed', { count })}
      </span>
    </button>
  );
};

function flashStep(stepName: string) {
  const card = document.querySelector(
    `.react-flow__node[data-id="${CSS.escape(stepName)}"] [data-${
      flowCanvasConsts.STEP_CONTEXT_MENU_ATTRIBUTE
    }]`,
  );
  card?.animate(
    [
      { boxShadow: '0 0 0 0 var(--danger-9)' },
      { boxShadow: '0 0 0 6px transparent' },
    ],
    { duration: 700, iterations: 2, easing: 'ease-out' },
  );
}

const JumpToFailedStepButton = ({
  failedStepName,
}: {
  failedStepName: string;
}) => {
  const [selectedStep, selectFailedStep, run, loopsIndexes] =
    useBuilderStateContext((state) => [
      state.selectedStep,
      state.selectFailedStep,
      state.run,
      state.loopsIndexes,
    ]);
  const revealStep = flowCanvasHooks.useRevealStep();
  const selectedStepOutput =
    run && selectedStep
      ? flowRunUtils.extractStepOutput(
          selectedStep,
          loopsIndexes,
          run.steps ?? {},
        )
      : null;
  if (
    selectedStep === failedStepName &&
    selectedStepOutput?.status === StepOutputStatus.FAILED
  ) {
    return null;
  }
  const handleClick = () => {
    selectFailedStep();
    revealStep({ stepName: failedStepName, animate: true });
  };
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleClick}
      className="text-danger-11 hover:text-danger-11"
    >
      <ArrowRight className="size-4" />
      {t('See error')}
    </Button>
  );
};
