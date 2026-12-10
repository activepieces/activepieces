import {
  FlowRetryStrategy,
  FlowRun,
  FlowRunStatus,
  FlowRunWithRetryError,
  isFailedState,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { flowRunsApi } from '@/features/flow-runs/api/flow-runs-api';
import { flowRunQueries } from '@/features/flow-runs/hooks/flow-run-hooks';
import { flowRunUtils } from '@/features/flow-runs/utils/flow-run-utils';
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

  const matchingCount = useMatchingCount(action);

  if (!action) {
    return null;
  }

  const copy = actionCopy(action, matchingCount);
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
      cancelButtonText={
        action.kind === 'cancel' ? t('Keep running') : undefined
      }
      confirmVariant={
        action.kind === 'cancel' || action.kind === 'archive'
          ? 'destructive'
          : 'default'
      }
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

function allMatchingFilters(action: RunAction | null) {
  if (
    action?.target.type !== 'selection' ||
    action.target.selection.mode !== 'all'
  ) {
    return null;
  }
  return runsFilters.read(action.target.searchParams);
}

function statusesInScope(kind: RunActionKind, status: FlowRunStatus[]) {
  switch (kind) {
    case 'retry-latest':
      return status.length > 0 ? status : runsFilters.failedStatuses();
    case 'retry-failed-step':
      return (status.length > 0 ? status : runsFilters.failedStatuses()).filter(
        isFailedState,
      );
    case 'cancel':
      return status.length > 0
        ? cancellableStatuses(status) ?? []
        : [FlowRunStatus.PAUSED, FlowRunStatus.QUEUED];
    case 'archive':
      return status;
  }
}

function useMatchingCount(action: RunAction | null): number | undefined {
  const filters = allMatchingFilters(action);
  const countable =
    !!filters &&
    filters.flowId.length === 0 &&
    !filters.failedStepName &&
    !filters.failedStepMessage &&
    !filters.includeArchived;
  const { data } = useQuery({
    queryKey: [
      'flow-run-action-count',
      filters?.createdAfter,
      filters?.createdBefore,
    ],
    enabled: countable,
    queryFn: () =>
      flowRunsApi.countByStatus({
        projectId: authenticationSession.getProjectId()!,
        createdAfter: filters?.createdAfter,
        createdBefore: filters?.createdBefore,
      }),
  });
  if (!countable || !data || action?.target.type !== 'selection') {
    return undefined;
  }
  const statuses = statusesInScope(action.kind, filters.status);
  const total = data.data
    .filter(
      (row) =>
        (statuses.length === 0 && action.kind === 'archive') ||
        statuses.includes(row.status),
    )
    .reduce((sum, row) => sum + row.count, 0);
  const excluded =
    action.target.selection.mode === 'all'
      ? action.target.selection.excluded.length
      : 0;
  return Math.max(0, total - excluded);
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
    status: scopedStatus(action.kind, selection.mode, filters.status),
    flowId: filters.flowId,
    createdAfter: filters.createdAfter,
    createdBefore: filters.createdBefore,
    failedStepName: filters.failedStepName,
    failedStepMessage: filters.failedStepMessage,
  };
}

function scopedStatus(
  kind: RunActionKind,
  mode: RunsSelection['mode'],
  status: FlowRunStatus[],
) {
  if (status.length > 0) {
    return status;
  }
  const retriesFailedByDefault =
    mode === 'all' && (kind === 'retry-latest' || kind === 'retry-failed-step');
  return retriesFailedByDefault ? runsFilters.failedStatuses() : undefined;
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

function actionCopy(action: RunAction, matchingCount: number | undefined) {
  const isAll =
    action.target.type === 'selection' &&
    action.target.selection.mode === 'all';
  const count =
    action.target.type === 'run'
      ? 1
      : action.target.selection.mode === 'some'
      ? action.target.selection.rows.length
      : matchingCount ?? 2;
  const hasCount = !isAll || matchingCount !== undefined;
  const filters = allMatchingFilters(action);
  const notes = [
    isAll && t('This applies to every page, not only the runs shown.'),
    isAll && scopeNote(action.kind, filters?.status ?? []),
    action.target.type === 'selection' &&
      action.target.selection.mode === 'all' &&
      action.target.selection.excluded.length > 0 &&
      t('runsUncheckedLeftOut', {
        count: action.target.selection.excluded.length,
      }),
  ].filter((note): note is string => !!note);
  const withNotes = (message: string) => [message, ...notes].join(' ');

  switch (action.kind) {
    case 'retry-latest':
      return {
        title: hasCount
          ? t('retryRunsOnLatestTitle', { count })
          : t('Retry all matching runs on the latest version?'),
        message: withNotes(
          t(
            "Each run starts again from the trigger on the flow's latest version. Its steps run again, so anything they sent to other apps can be sent twice.",
          ),
        ),
        button: t('retryRunsButton', { count }),
      };
    case 'retry-failed-step':
      return {
        title: hasCount
          ? t('retryRunsFromFailedStepTitle', { count })
          : t('Retry all matching runs from the failed step?'),
        message: withNotes(
          t(
            'Each run continues from the step that failed, on the same version. The steps after it run again.',
          ),
        ),
        button: t('retryRunsButton', { count }),
      };
    case 'cancel':
      return {
        title: hasCount
          ? t('cancelRunsTitle', { count })
          : t('Cancel all matching runs?'),
        message: withNotes(
          count === 1 && !isAll
            ? t("The run stops and won't continue.")
            : t("Paused and queued runs stop and won't continue."),
        ),
        button: t('cancelRunsButton', { count }),
      };
    case 'archive':
      return {
        title: hasCount
          ? t('archiveRunsTitle', { count })
          : t('Archive all matching runs?'),
        message: withNotes(
          t(
            "Archived runs leave this list. Turn on Show archived to see them. Archiving can't be undone.",
          ),
        ),
        button: t('archiveRunsButton', { count }),
      };
  }
}

function scopeNote(kind: RunActionKind, status: FlowRunStatus[]) {
  if (kind !== 'retry-latest' && kind !== 'retry-failed-step') {
    return undefined;
  }
  if (status.length === 0) {
    return t('Only runs that failed are retried.');
  }
  const labels = Array.from(
    new Set(status.map((s) => flowRunUtils.getStatusLabel(s))),
  );
  return t('Runs with status {statuses} are retried.', {
    statuses: labels.join(', '),
  });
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
