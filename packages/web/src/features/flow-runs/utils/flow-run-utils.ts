import { isNil } from '@activepieces/core-utils';
import {
  executionJournal,
  FlowActionType,
  FlowRun,
  FlowRunStatus,
  flowStructureUtil,
  FlowVersion,
  isFailedState,
  StepOutput,
  StepOutputStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  CircleStop,
  CircleX,
  Clock,
  LoaderCircle,
  LucideIcon,
  PauseIcon,
  Timer,
  TimerOff,
} from 'lucide-react';

import { Status, statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

export const flowRunUtils = {
  updateRunSteps: (
    steps: Record<string, StepOutput>,
    stepName: string,
    path: readonly [string, number][],
    output: StepOutput,
  ) => {
    return executionJournal.upsertStep({
      stepName,
      stepOutput: output,
      path,
      steps,
      createLoopIterationIfNotExists: true,
    });
  },
  /*
   * Find the last step that has a status , or the last failed step
   */
  findLastStepWithStatus(
    runStatus: FlowRunStatus,
    steps: Record<string, StepOutput>,
  ): string | null {
    let lastStepWithStatus: string | null = null;
    if (runStatus === FlowRunStatus.SUCCEEDED) {
      return null;
    }
    const runFailed = isFailedState(runStatus);

    Object.entries(steps).forEach(([stepName, step]) => {
      if (runFailed && step.status === StepOutputStatus.FAILED) {
        lastStepWithStatus = stepName;
      }
      if (!runFailed) {
        lastStepWithStatus = stepName;
      }

      if (step.type === FlowActionType.LOOP_ON_ITEMS && step.output) {
        const iterations = step.output.iterations;
        iterations.forEach((iteration) => {
          const lastOneInIteration = flowRunUtils.findLastStepWithStatus(
            runStatus,
            iteration,
          );
          if (!isNil(lastOneInIteration)) {
            lastStepWithStatus = lastOneInIteration;
          }
        });
      }
    });
    return lastStepWithStatus;
  },
  pinLoopsToIterationsWithFailedStep(
    run: FlowRun,
    //runs get updated if they aren't terminated yet, so we shouldn't reset the loops state on each update
    currentLoopsState: Record<string, number>,
    options?: { liveFollowPaused?: boolean },
  ) {
    const loopsOutputs = executionJournal.getLoopSteps(run.steps);
    const latestStep = run.steps
      ? flowRunUtils.findLastStepWithStatus(run.status, run.steps)
      : null;
    const result = { ...currentLoopsState };

    Object.entries(loopsOutputs).forEach(([loopName, loopOutput]) => {
      const doesLoopIncludeLatestStep =
        latestStep && executionJournal.isChildOf(loopOutput, latestStep);

      if (isNil(loopOutput.output)) {
        result[loopName] = 0;
        return;
      }
      if (
        doesLoopIncludeLatestStep &&
        loopOutput.output &&
        !options?.liveFollowPaused
      ) {
        result[loopName] = loopOutput.output.iterations.length - 1;
        return;
      }
      result[loopName] = currentLoopsState[loopName] ?? 0;
    });
    return result;
  },
  snapLoopsToLatestIteration(
    run: FlowRun,
    currentLoopsState: Record<string, number>,
  ): Record<string, number> {
    const loopsOutputs = executionJournal.getLoopSteps(run.steps);
    const result = { ...currentLoopsState };
    Object.entries(loopsOutputs).forEach(([loopName, loopOutput]) => {
      if (!isNil(loopOutput.output)) {
        result[loopName] = loopOutput.output.iterations.length - 1;
      }
    });
    return result;
  },

  extractStepOutput: (
    stepName: string,
    loopsIndexes: Record<string, number>,
    runOutput: Record<string, StepOutput>,
  ): StepOutput | undefined => {
    const stepOutput = runOutput[stepName];
    if (!isNil(stepOutput)) {
      return stepOutput;
    }

    const path =
      executionJournal.getPathToStep(runOutput, stepName, loopsIndexes) ?? [];
    try {
      return executionJournal.getStep({ stepName, path, steps: runOutput });
    } catch (error) {
      return undefined;
    }
  },

  getStatusIconForStep(stepOutput: StepOutputStatus): {
    Icon: LucideIcon;
    text: string;
  } {
    switch (stepOutput) {
      case StepOutputStatus.RUNNING:
        return { Icon: Timer, text: t('Running') };
      case StepOutputStatus.PAUSED:
        return { Icon: PauseIcon, text: t('Paused') };
      case StepOutputStatus.STOPPED:
      case StepOutputStatus.SUCCEEDED:
        return { Icon: CircleCheck, text: t('Succeeded') };
      case StepOutputStatus.FAILED:
        return { Icon: CircleAlert, text: t('Failed') };
    }
  },

  getStatusContainerClassName({
    status,
    withPaddingAndAnimation = false,
  }: {
    status: Status;
    withPaddingAndAnimation?: boolean;
  }) {
    const colors = statusColors.of(status);
    return cn(
      'text-xs border rounded-md leading-tight',
      colors.text,
      colors.background,
      colors.border,
      withPaddingAndAnimation &&
        'flex gap-1 animate-in fade-in slide-in-from-bottom-2 duration-500 items-center  justify-center px-2 py-0.5',
    );
  },

  getStatusIcon(status: FlowRunStatus): LucideIcon {
    return RUN_STATUS_DISPLAY[status].Icon;
  },
  getStatusLabel(status: FlowRunStatus): string {
    return RUN_STATUS_DISPLAY[status].label();
  },
  getFailureKindReason(status: FlowRunStatus): string | null {
    switch (status) {
      case FlowRunStatus.MEMORY_LIMIT_EXCEEDED:
        return t('Ran out of memory');
      case FlowRunStatus.LOG_SIZE_EXCEEDED:
        return t('Run data too large');
      case FlowRunStatus.QUOTA_EXCEEDED:
        return t('Out of credits');
      case FlowRunStatus.INTERNAL_ERROR:
        return t('Internal error');
      default:
        return null;
    }
  },
  isBadgedFailed(status: FlowRunStatus): boolean {
    return RUN_STATUS_DISPLAY[status].label() === t('Failed');
  },
  getRunReason(run: Pick<FlowRun, 'status' | 'failedStep'>): string | null {
    const kindReason = flowRunUtils.getFailureKindReason(run.status);
    const failedStep = run.failedStep;
    if (isNil(failedStep)) {
      return kindReason;
    }
    if (kindReason) {
      return t('{reason} at {stepName}', {
        reason: kindReason,
        stepName: failedStep.displayName,
      });
    }
    const firstLine = failedStep.message
      ?.split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0);
    return firstLine
      ? t('Failed at {stepName}: {message}', {
          stepName: failedStep.displayName,
          message: firstLine,
        })
      : t('Failed at {stepName}', { stepName: failedStep.displayName });
  },
  mayProcessInBatches({
    versions,
    includesUnlistedRuns,
  }: {
    versions: (FlowVersion | undefined)[];
    includesUnlistedRuns: boolean;
  }): boolean {
    if (includesUnlistedRuns) {
      return true;
    }
    return versions.some(
      (version) =>
        isNil(version) ||
        flowStructureUtil.getBatchSteps(version.trigger).length > 0,
    );
  },
  getStatusLabelOverride(status: FlowRunStatus): string {
    return flowRunUtils.getStatusLabel(status);
  },
};

const RUN_STATUS_DISPLAY: Record<
  FlowRunStatus,
  { Icon: LucideIcon; label: () => string }
> = {
  [FlowRunStatus.SUCCEEDED]: { Icon: CircleCheck, label: () => t('Succeeded') },
  [FlowRunStatus.FAILED]: { Icon: CircleX, label: () => t('Failed') },
  [FlowRunStatus.MEMORY_LIMIT_EXCEEDED]: {
    Icon: CircleX,
    label: () => t('Failed'),
  },
  [FlowRunStatus.LOG_SIZE_EXCEEDED]: {
    Icon: CircleX,
    label: () => t('Failed'),
  },
  [FlowRunStatus.QUOTA_EXCEEDED]: { Icon: CircleX, label: () => t('Failed') },
  [FlowRunStatus.INTERNAL_ERROR]: { Icon: CircleX, label: () => t('Failed') },
  [FlowRunStatus.RUNNING]: { Icon: LoaderCircle, label: () => t('Running') },
  [FlowRunStatus.QUEUED]: { Icon: Clock, label: () => t('Queued') },
  [FlowRunStatus.PAUSED]: { Icon: CirclePause, label: () => t('Paused') },
  [FlowRunStatus.CANCELED]: { Icon: CircleStop, label: () => t('Stopped') },
  [FlowRunStatus.TIMEOUT]: { Icon: TimerOff, label: () => t('Timed out') },
};

// The one meaning of "failed" in counts and filters: the Flows marker, Home's
// Needs attention and the Runs "Failed" filter all use this set. Timed-out runs
// count as failed but keep their own "Timed out" label in lists.
export const FAILED_RUN_STATUSES: FlowRunStatus[] = [
  FlowRunStatus.FAILED,
  FlowRunStatus.INTERNAL_ERROR,
  FlowRunStatus.QUOTA_EXCEEDED,
  FlowRunStatus.MEMORY_LIMIT_EXCEEDED,
  FlowRunStatus.LOG_SIZE_EXCEEDED,
  FlowRunStatus.TIMEOUT,
];
