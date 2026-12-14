import {
  ApFlagId,
  FlowRunStatus,
  isFailedState,
  isFlowRunStateTerminal,
  StepOutputStatus,
} from '@activepieces/shared';
import { useReactFlow } from '@xyflow/react';
import { t } from 'i18next';
import { ArrowRight, Info, Magnet } from 'lucide-react';
import { useMemo } from 'react';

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
import { flowCanvasUtils } from '../utils/flow-canvas-utils';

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
  return (
    <LargeWidgetWrapper
      containerClassName={cn(
        'text-xs leading-tight rounded-md bg-gray-1 border border-gray-6',
        statusColors.of(run.status).text,
        { '@container': failedIterations > 0 },
      )}
      key={run.id + run.status}
    >
      <div
        className={cn('flex items-center justify-between w-full flex-wrap', {
          '@max-[720px]:grid @max-[720px]:grid-cols-[1fr_auto] @max-[720px]:items-end':
            failedIterations > 0,
        })}
      >
        <div className="flex items-center text-sm shrink-0 @max-[720px]:col-span-2">
          <Icon className="size-5 mr-2" />
          <span className="text-gray-12 font-medium">
            {getStatusText({
              status: run.status,
              timeout: timeoutSeconds ?? -1,
              memoryLimit: memoryLimit ?? -1,
              logSizeLimit: logSizeLimit ?? -1,
            })}
          </span>

          <div className="shrink-0 text-gray-12">
            {isRunTerminal && (
              <>
                &nbsp;-&nbsp;
                {run.startTime && (
                  <DateSection
                    text={t('Started')}
                    dateOrDuration={formatUtils.formatDateWithTime(
                      new Date(run.startTime),
                      true,
                    )}
                  />
                )}
                {', '}
                {run.finishTime && run.startTime && (
                  <DateSection
                    text={t('Took')}
                    dateOrDuration={formatUtils.formatDuration(
                      new Date(run.finishTime).getTime() -
                        new Date(run.startTime).getTime(),
                    )}
                  />
                )}
              </>
            )}
          </div>
          {isRunTerminal && !isTimelineEmpty(run.timeline) && (
            <HoverCard openDelay={200} closeDelay={100}>
              <HoverCardTrigger className="ml-1 inline-flex cursor-default items-center">
                <Info className="size-4 text-gray-11" />
              </HoverCardTrigger>
              <HoverCardContent className="w-[28rem] p-3">
                <TimelineBar timeline={run.timeline} />
              </HoverCardContent>
            </HoverCard>
          )}
        </div>
        {failedIterations > 0 && (
          <div className="ms-3 me-auto flex items-center text-sm @max-[720px]:ms-7">
            <FailedIterationsButton count={failedIterations} />
          </div>
        )}

        <div className="flex items-center gap-2">
          <ResumeLiveFollowButton isRunTerminal={isRunTerminal} />
          {run.failedStep && (
            <JumpToFailedStepButton failedStepName={run.failedStep.name} />
          )}
          <EditFlowOrViewDraftButton
            onCanvas={false}
          ></EditFlowOrViewDraftButton>
        </div>
      </div>
    </LargeWidgetWrapper>
  );
};
RunInfoWidget.displayName = 'RunInfoWidget';
export { RunInfoWidget };

const DateSection = ({
  text,
  dateOrDuration,
}: {
  text: string;
  dateOrDuration: string;
}) => {
  return (
    <>
      <span>{`${text}: `}</span>
      <span>{`${dateOrDuration}`}</span>
    </>
  );
};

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
      {t('Follow run updates')}
    </Button>
  );
};

const FailedIterationsButton = ({ count }: { count: number }) => {
  const [run, setLoopIndex, selectStepByName] = useBuilderStateContext(
    (state) => [state.run, state.setLoopIndex, state.selectStepByName],
  );
  const { fitView } = useReactFlow();
  const handleClick = () => {
    const failure = flowRunUtils.findFirstFailure(run?.steps ?? {});
    if (!failure) {
      return;
    }
    const [outerLoop, ...innerLoops] = Object.entries(failure.loopsIndexes);
    if (outerLoop) {
      setLoopIndex({
        stepName: outerLoop[0],
        index: outerLoop[1],
        steps: run?.steps ?? {},
        childLoopsIndexes: Object.fromEntries(innerLoops),
      });
    }
    selectStepByName(failure.stepName);
    fitView(flowCanvasUtils.createFocusStepInGraphParams(failure.stepName));
  };
  return (
    <button
      type="button"
      onClick={handleClick}
      className="rounded-sm text-danger-11 hover:underline focus-visible:outline-none focus-visible:ring-[1.5px] focus-visible:ring-accent-9"
    >
      {t(
        '{count, plural, =1 {1 iteration failed} other {# iterations failed}}',
        { count },
      )}
    </button>
  );
};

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
  const { fitView } = useReactFlow();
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
    fitView(flowCanvasUtils.createFocusStepInGraphParams(failedStepName));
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
