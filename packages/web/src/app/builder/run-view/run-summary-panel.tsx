import {
  ApEdition,
  ApFlagId,
  FlowRun,
  FlowRunStatus,
  Step,
  StepOutput,
  StepOutputStatus,
  flowStructureUtil,
  isFlowRunStateTerminal,
  isNil,
} from '@activepieces/shared';
import { useReactFlow } from '@xyflow/react';
import { t } from 'i18next';
import { CircleDashed } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';

import { StatusBadge } from '@/components/custom/status-badge';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { StepStatusIcon, flowRunUtils } from '@/features/flow-runs';
import {
  isTimelineEmpty,
  TimelineBar,
} from '@/features/flow-runs/components/timeline-bar';
import { flowHooks } from '@/features/flows';
import { stepsHooks } from '@/features/pieces';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { formatUtils } from '@/lib/format-utils';
import { FlowVersionStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { useBuilderStateContext } from '../builder-hooks';
import { flowCanvasUtils } from '../flow-canvas/utils/flow-canvas-utils';
import { BatchChildContextStrip } from '../run-details/batch-child-context-strip';

import { RunStatusLabel } from './run-status-label';

export const RunSummaryPanel = () => {
  const [run, flowVersion, publishedVersionId, loopsIndexes, selectStepByName] =
    useBuilderStateContext((state) => [
      state.run,
      state.flowVersion,
      state.flow.publishedVersionId,
      state.loopsIndexes,
      state.selectStepByName,
    ]);
  const { fitView } = useReactFlow();
  const versionNumber = flowHooks.useGetFlowVersionNumber({
    flowId: flowVersion.flowId,
    versionId: flowVersion.id,
  });
  const reason = useRunFailureReason(run);
  const { data: retentionDays } = flagsHooks.useFlag<number>(
    ApFlagId.EXECUTION_DATA_RETENTION_DAYS,
  );
  if (isNil(run)) {
    return null;
  }
  const isTerminal = isFlowRunStateTerminal({
    status: run.status,
    ignoreInternalError: false,
  });
  const steps = flowStructureUtil.getAllSteps(flowVersion.trigger);
  const runSteps = (run.steps ?? {}) as Record<string, StepOutput>;
  const hasStepData = Object.keys(runSteps).length > 0;
  const focusStep = (stepName: string) => {
    selectStepByName(stepName);
    fitView(flowCanvasUtils.createFocusStepInGraphParams(stepName));
  };
  const duration =
    run.startTime && run.finishTime
      ? formatUtils.formatDuration(
          new Date(run.finishTime).getTime() -
            new Date(run.startTime).getTime(),
          true,
        )
      : null;

  return (
    <div className="flex h-full w-full flex-col" data-testid="run-summary">
      <div className="flex min-h-12 items-center gap-2 border-b px-4 py-2">
        <h2 className="text-base font-semibold text-gray-12">
          {t('Run summary')}
        </h2>
      </div>
      <ScrollArea className="min-h-0 grow">
        <div className="flex flex-col gap-6 p-4">
          <BatchChildContextStrip />
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 text-sm">
            <SummaryRow label={t('Status')}>
              <RunStatusLabel status={run.status} />
            </SummaryRow>
            {run.startTime && (
              <SummaryRow label={t('Started')}>
                <span className="whitespace-nowrap tabular-nums">
                  {formatUtils.formatDateWithTime(
                    new Date(run.startTime),
                    true,
                  )}
                </span>
              </SummaryRow>
            )}
            {isTerminal && duration && (
              <SummaryRow label={t('Duration')}>
                <span className="tabular-nums">{duration}</span>
              </SummaryRow>
            )}
            <SummaryRow label={t('Version')}>
              <span className="flex items-center gap-2">
                <span className="whitespace-nowrap tabular-nums">
                  {t('Version #{number}', { number: versionNumber })}
                </span>
                {flowVersion.id === publishedVersionId && (
                  <StatusBadge
                    status={FlowVersionStatus.PUBLISHED}
                    text={t('Published')}
                  />
                )}
              </span>
            </SummaryRow>
            <SummaryRow label={t('Trigger')}>
              <TextWithTooltip tooltipMessage={flowVersion.trigger.displayName}>
                <span className="truncate">
                  {flowCanvasUtils.getStepDisplayName(flowVersion.trigger)}
                </span>
              </TextWithTooltip>
            </SummaryRow>
          </dl>

          {reason && (
            <div className="flex flex-col gap-1 rounded-lg bg-gray-2 p-3 text-sm">
              <span className="font-medium text-danger-11">{reason.title}</span>
              {reason.detail && (
                <span className="break-words text-gray-12">
                  {reason.detail}
                </span>
              )}
              {run.status === FlowRunStatus.QUOTA_EXCEEDED && (
                <OutOfCreditsAction />
              )}
            </div>
          )}

          {isTerminal && !isTimelineEmpty(run.timeline) && run.timeline && (
            <TimelineBar timeline={run.timeline} />
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-gray-12">{t('Steps')}</h3>
            {!hasStepData && isTerminal ? (
              <p className="text-sm text-gray-11">
                {isNil(run.logsFileId)
                  ? t(
                      'Logs are kept for {days} days after execution and then deleted.',
                      { days: retentionDays },
                    )
                  : t('No step ran in this run.')}
              </p>
            ) : (
              <ol className="flex flex-col">
                {steps.map((step) => (
                  <RunStepRow
                    key={step.name}
                    step={step}
                    stepIndex={flowStructureUtil.getStepNumber(
                      flowVersion.trigger,
                      step.name,
                    )}
                    displayName={flowCanvasUtils.getStepDisplayName(step)}
                    output={
                      hasStepData
                        ? flowRunUtils.extractStepOutput(
                            step.name,
                            loopsIndexes,
                            runSteps,
                          )
                        : undefined
                    }
                    isFailedStep={run.failedStep?.name === step.name}
                    onSelect={() => focusStep(step.name)}
                  />
                ))}
              </ol>
            )}
          </section>
        </div>
      </ScrollArea>
    </div>
  );
};

const OutOfCreditsAction = () => {
  const isPlatformAdmin = useIsPlatformAdmin();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  if (!isPlatformAdmin || edition === ApEdition.COMMUNITY) {
    return (
      <span className="text-gray-11">
        {t('Ask your organization admin for more credits.')}
      </span>
    );
  }
  return (
    <Button asChild variant="link" size="sm" className="h-auto self-start">
      <Link to="/platform/billing">{t('Get more credits')}</Link>
    </Button>
  );
};

const SummaryRow = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <>
    <dt className="text-gray-11">{label}</dt>
    <dd className="flex min-w-0 items-center text-gray-12">{children}</dd>
  </>
);

const RunStepRow = ({
  step,
  stepIndex,
  displayName,
  output,
  isFailedStep,
  onSelect,
}: {
  step: Step;
  stepIndex: number;
  displayName: string;
  output: StepOutput | undefined;
  isFailedStep: boolean;
  onSelect: () => void;
}) => {
  const { stepMetadata } = stepsHooks.useStepMetadata({ step });
  const status = output?.status;
  const statusText = status
    ? flowRunUtils.getStatusIconForStep(status).text
    : t("Didn't run");
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          'flex min-h-10 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-gray-3 focus-visible:outline-2 focus-visible:outline-gray-9',
          { 'bg-danger-3 hover:bg-danger-4': isFailedStep },
        )}
      >
        <span className="flex size-4 shrink-0 items-center justify-center">
          {status ? (
            <StepStatusIcon status={status} size="4" hideTooltip={true} />
          ) : (
            <CircleDashed className="size-4 text-gray-11" />
          )}
        </span>
        <span className="flex min-w-0 grow flex-col">
          <TextWithTooltip tooltipMessage={`${stepIndex}. ${displayName}`}>
            <span
              className={cn('truncate text-sm', {
                'text-gray-11': isNil(status),
                'text-gray-12': !isNil(status),
              })}
            >
              {stepIndex}. {displayName}
            </span>
          </TextWithTooltip>
          {stepMetadata?.displayName && (
            <span className="truncate text-xs text-gray-11">
              {stepMetadata.displayName}
            </span>
          )}
          {isFailedStep && output?.errorMessage && (
            <span className="line-clamp-2 text-xs text-danger-11">
              {formatErrorLine(output.errorMessage)}
            </span>
          )}
        </span>
        <span className="sr-only">{statusText}</span>
        {status && status !== StepOutputStatus.RUNNING && (
          <span className="shrink-0 text-xs text-gray-11 tabular-nums">
            {formatUtils.formatDuration(output?.duration ?? 0, true)}
          </span>
        )}
        {!status && (
          <span className="shrink-0 text-xs text-gray-11">{statusText}</span>
        )}
      </button>
    </li>
  );
};

function formatErrorLine(errorMessage: unknown): string {
  const text =
    typeof errorMessage === 'string'
      ? errorMessage
      : JSON.stringify(errorMessage);
  return text.split('\n')[0];
}

function useRunFailureReason(run: FlowRun | null) {
  const { data: timeoutSeconds } = flagsHooks.useFlag<number>(
    ApFlagId.FLOW_RUN_TIME_SECONDS,
  );
  const { data: memoryLimit } = flagsHooks.useFlag<number>(
    ApFlagId.FLOW_RUN_MEMORY_LIMIT_KB,
  );
  const { data: logSizeLimit } = flagsHooks.useFlag<number>(
    ApFlagId.FLOW_RUN_LOG_SIZE_LIMIT_MB,
  );
  if (isNil(run)) {
    return null;
  }
  switch (run.status) {
    case FlowRunStatus.QUOTA_EXCEEDED:
      return {
        title: t('Out of credits'),
        detail: t(
          'This run stopped because your organization ran out of credits. Retry it once credits are available.',
        ),
      };
    case FlowRunStatus.LOG_SIZE_EXCEEDED:
      return {
        title: t('Output too large'),
        detail: t(
          'Run failed due to output of steps exceeding the log size limit of {logSizeLimit} MB',
          { logSizeLimit: logSizeLimit ?? -1 },
        ),
      };
    case FlowRunStatus.MEMORY_LIMIT_EXCEEDED:
      return {
        title: t('Memory limit reached'),
        detail: t(
          'Run failed due to exceeding the memory limit of {memoryLimit} MB',
          { memoryLimit: Math.floor((memoryLimit ?? -1) / 1024) },
        ),
      };
    case FlowRunStatus.TIMEOUT:
      return {
        title: t('Timed out'),
        detail: t(
          'Run exceeded {timeout} seconds, try to optimize your steps.',
          {
            timeout: timeoutSeconds ?? -1,
          },
        ),
      };
    case FlowRunStatus.INTERNAL_ERROR:
      return {
        title: t('Internal error'),
        detail: t('Run failed with an internal error, contact support.'),
      };
    case FlowRunStatus.FAILED:
      return run.failedStep
        ? {
            title: t('Failed at {step}', {
              step: run.failedStep.displayName,
            }),
            detail: run.failedStep.message
              ? formatErrorLine(run.failedStep.message)
              : null,
          }
        : null;
    default:
      return null;
  }
}
