import {
  FlowRetryStrategy,
  FlowRun,
  FlowRunStatus,
  FlowRunWithRetryError,
} from '@activepieces/shared';
import { t } from 'i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { flowRunsApi } from '@/features/flow-runs/api/flow-runs-api';
import { flowRunQueries } from '@/features/flow-runs/hooks/flow-run-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { runsFilters } from './runs-filters';
import { RunsSelection, runsSelection, SelectedRow } from './runs-selection';

export function RunActionDialog({
  action,
  onOpenChange,
  onRetried,
  onDone,
}: RunActionDialogProps) {
  const rows = action ? targetRows(action) : [];
  const needsBatchCheck =
    action?.kind === 'cancel' || action?.kind === 'retry-failed-step';
  const mayProcessInBatches = flowRunQueries.useMayProcessInBatches({
    runs: rows,
    includesUnlistedRuns:
      action?.target.type === 'selection' &&
      action.target.selection.mode === 'all',
    enabled: needsBatchCheck && rows.length > 0,
  });

  if (!action) {
    return null;
  }

  const copy = actionCopy(action);
  const warning =
    needsBatchCheck && mayProcessInBatches
      ? action.kind === 'cancel'
        ? t(
            'Some of these runs may process items in batches. Cancelling stops batches that are queued or paused, and a paused batch loses its approval or delay. Batches that are already running finish.',
          )
        : t(
            'If a batch step failed, retrying can run its batches again, including the ones that already succeeded. Anything they sent to other apps can be sent twice.',
          )
      : undefined;

  return (
    <ConfirmationDeleteDialog
      open
      onOpenChange={onOpenChange}
      title={copy.title}
      message={copy.message}
      warning={warning}
      buttonText={copy.button}
      cancelButtonText={action.kind === 'cancel' ? t('Keep running') : undefined}
      confirmVariant={action.kind === 'cancel' ? 'destructive' : 'default'}
      contentClassName="max-w-md"
      mutationFn={async () => {
        const result = await runAction(action);
        if (result) {
          onRetried(result);
        }
        onDone();
      }}
    />
  );
}

async function runAction(
  action: RunAction,
): Promise<FlowRunWithRetryError[] | undefined> {
  const projectId = authenticationSession.getProjectId()!;
  const scope = requestScope(action);
  switch (action.kind) {
    case 'retry-latest':
    case 'retry-failed-step':
      return flowRunsApi.bulkRetry({
        projectId,
        ...scope,
        strategy:
          action.kind === 'retry-latest'
            ? FlowRetryStrategy.ON_LATEST_VERSION
            : FlowRetryStrategy.FROM_FAILED_STEP,
      });
    case 'cancel':
      await flowRunsApi.bulkCancel({
        projectId,
        flowRunIds: scope.flowRunIds,
        excludeFlowRunIds: scope.excludeFlowRunIds,
        flowId: scope.flowId,
        createdAfter: scope.createdAfter,
        createdBefore: scope.createdBefore,
        status: cancellableStatuses(scope.status),
      });
      return undefined;
    case 'archive':
      await flowRunsApi.bulkArchive({ projectId, ...scope });
      return undefined;
  }
}

function requestScope(action: RunAction) {
  if (action.target.type === 'run') {
    return { flowRunIds: [action.target.run.id] };
  }
  const { selection, searchParams } = action.target;
  const filters = runsFilters.read(searchParams);
  return {
    flowRunIds:
      selection.mode === 'some'
        ? selection.rows.map((row) => row.id)
        : undefined,
    excludeFlowRunIds:
      selection.mode === 'all' ? selection.excluded : undefined,
    status: filters.status.length > 0 ? filters.status : undefined,
    flowId: filters.flowId,
    createdAfter: filters.createdAfter,
    createdBefore: filters.createdBefore,
    failedStepName: filters.failedStepName,
    failedStepMessage: filters.failedStepMessage,
  };
}

function cancellableStatuses(statuses: FlowRunStatus[] | undefined) {
  if (!statuses) {
    return undefined;
  }
  return statuses.filter(
    (s): s is typeof FlowRunStatus.PAUSED | typeof FlowRunStatus.QUEUED =>
      s === FlowRunStatus.PAUSED || s === FlowRunStatus.QUEUED,
  );
}

function targetRows(action: RunAction): SelectedRow[] {
  if (action.target.type === 'run') {
    return [runsSelection.toRow(action.target.run)];
  }
  return action.target.rows;
}

function actionCopy(action: RunAction) {
  const isAll =
    action.target.type === 'selection' &&
    action.target.selection.mode === 'all';
  const count =
    action.target.type === 'run'
      ? 1
      : action.target.selection.mode === 'some'
      ? action.target.selection.rows.length
      : 2;
  const excluded =
    action.target.type === 'selection' && action.target.selection.mode === 'all'
      ? action.target.selection.excluded.length
      : 0;
  const excludedNote =
    excluded > 0
      ? ` ${t(
          '{count, plural, =1 {1 run you unchecked is left out.} other {# runs you unchecked are left out.}}',
          { count: excluded },
        )}`
      : '';

  switch (action.kind) {
    case 'retry-latest':
      return {
        title: isAll
          ? t('Retry all matching runs on the latest version?')
          : t(
              '{count, plural, =1 {Retry run on the latest version?} other {Retry # runs on the latest version?}}',
              { count },
            ),
        message:
          t(
            "Each run starts again from the trigger on the flow's latest version. Its steps run again, so anything they sent to other apps can be sent twice.",
          ) + excludedNote,
        button: t('{count, plural, =1 {Retry run} other {Retry runs}}', {
          count,
        }),
      };
    case 'retry-failed-step':
      return {
        title: isAll
          ? t('Retry all matching runs from the failed step?')
          : t(
              '{count, plural, =1 {Retry run from the failed step?} other {Retry # runs from the failed step?}}',
              { count },
            ),
        message:
          t(
            'Each run continues from the step that failed, on the same version. The steps after it run again.',
          ) + excludedNote,
        button: t('{count, plural, =1 {Retry run} other {Retry runs}}', {
          count,
        }),
      };
    case 'cancel':
      return {
        title: isAll
          ? t('Cancel all matching runs?')
          : t('{count, plural, =1 {Cancel run?} other {Cancel # runs?}}', {
              count,
            }),
        message:
          t("Paused and queued runs stop and won't continue.") + excludedNote,
        button: t('{count, plural, =1 {Cancel run} other {Cancel runs}}', {
          count,
        }),
      };
    case 'archive':
      return {
        title: isAll
          ? t('Archive all matching runs?')
          : t('{count, plural, =1 {Archive run?} other {Archive # runs?}}', {
              count,
            }),
        message:
          t(
            'Archived runs are hidden from this list. Turn on Show archived to see them.',
          ) + excludedNote,
        button: t('{count, plural, =1 {Archive run} other {Archive runs}}', {
          count,
        }),
      };
  }
}

type RunActionDialogProps = {
  action: RunAction | null;
  onOpenChange: (open: boolean) => void;
  onRetried: (runs: FlowRunWithRetryError[]) => void;
  onDone: () => void;
};

export type RunActionKind =
  | 'retry-latest'
  | 'retry-failed-step'
  | 'cancel'
  | 'archive';

export type RunAction = {
  kind: RunActionKind;
  target:
    | { type: 'run'; run: FlowRun }
    | {
        type: 'selection';
        selection: RunsSelection;
        rows: SelectedRow[];
        searchParams: URLSearchParams;
      };
};
