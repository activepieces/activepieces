import { Permission } from '@activepieces/core-utils';
import {
  FlowRun,
  FlowRunWithRetryError,
  isFlowRunStateTerminal,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
  PAGE_SIZE_OPTIONS,
} from '@/components/custom/data-table';
import { RefreshFailedNote } from '@/components/custom/refresh-failed-note';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { assistantActions } from '@/features/assistant/assistant-actions';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { flowRunsApi } from '@/features/flow-runs/api/flow-runs-api';
import { flowHooks } from '@/features/flows/hooks/flow-hooks';
import {
  useAuthorization,
  useIsPlatformAdmin,
} from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { useNewWindow } from '@/lib/navigation-utils';

import { FailedRetryRunsDialog } from './failed-retry-runs-dialog';
import { FailedStepDialog } from './failed-step-dialog';
import { RunAction, RunActionDialog, RunActionKind } from './run-action-dialog';
import { RunsBulkBar } from './runs-bulk-bar';
import { RunsEmptyState, RunsEmptyStateKind } from './runs-empty-state';
import { RUN_IDS_QUERY_PARAM, runsFilters } from './runs-filters';
import { RunsList } from './runs-list';
import { RunsSelection, runsSelection } from './runs-selection';
import { RunsToolbar } from './runs-toolbar';

export const RunsTable = ({ notice }: RunsTableProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const openNewWindow = useNewWindow();
  const projectId = authenticationSession.getProjectId()!;
  const { checkAccess } = useAuthorization();
  const canWriteRun = checkAccess(Permission.WRITE_RUN);
  const canReadFlow = checkAccess(Permission.READ_FLOW);
  const canViewInternalError = useIsPlatformAdmin();
  const assistantAvailable = useAssistantAvailable();

  const [selection, setSelection] = useState<RunsSelection>(
    runsSelection.EMPTY,
  );
  const [pendingAction, setPendingAction] = useState<RunAction | null>(null);
  const [errorDialogRun, setErrorDialogRun] = useState<FlowRun | null>(null);
  const [failedRetryRuns, setFailedRetryRuns] = useState<
    Required<FlowRunWithRetryError>[]
  >([]);
  const [failedRetryDialogOpen, setFailedRetryDialogOpen] = useState(false);

  const hasDateRange = searchParams.has('createdAfter');
  useEffect(() => {
    if (hasDateRange) return;
    setSearchParams((prev) => runsFilters.withDefaultDateRange(prev), {
      replace: true,
    });
  }, [hasDateRange, setSearchParams]);

  const filters = runsFilters.read(searchParams);
  const {
    data,
    isLoading,
    isLoadingError,
    isRefetchError,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ['flow-run-table', searchParams.toString(), projectId],
    enabled: hasDateRange,
    staleTime: 0,
    gcTime: 0,
    queryFn: () =>
      flowRunsApi.list({
        projectId,
        status: filters.status,
        flowId: filters.flowId,
        cursor: filters.cursor,
        limit: filters.limit,
        includeArchived: filters.includeArchived,
        createdAfter: filters.createdAfter,
        createdBefore: filters.createdBefore,
        failedStepName: filters.failedStepName,
        failedStepMessage: filters.failedStepMessage,
        flowRunIds: filters.flowRunIds,
      }),
    refetchInterval: (query) =>
      query.state.data?.data.some(
        (run) =>
          !isFlowRunStateTerminal({
            status: run.status,
            ignoreInternalError: false,
          }),
      )
        ? RUNNING_POLL_MS
        : false,
  });
  const runs = data?.data ?? [];
  const isEmptyPage = !isLoading && !isLoadingError && runs.length === 0;
  const hasActiveFilters = runsFilters.hasActiveFilters(searchParams);

  const { data: anyRun, isLoading: isProbing } = useQuery({
    queryKey: ['flow-run-table-any', projectId],
    enabled: isEmptyPage && !hasActiveFilters,
    queryFn: () => flowRunsApi.list({ projectId, limit: 1 }),
  });

  const { data: flowsPage } = flowHooks.useFlows({
    limit: 1000,
    cursor: undefined,
  });
  const flowOptions =
    flowsPage?.data.map((flow) => ({
      label: flow.version.displayName,
      value: flow.id,
    })) ?? [];

  const retriedRunIds = searchParams.getAll(RUN_IDS_QUERY_PARAM);
  const isViewingRetried = retriedRunIds.length > 0;

  const clearSelection = () => setSelection(runsSelection.EMPTY);
  const clearFilters = () => {
    clearSelection();
    setSearchParams((prev) => runsFilters.cleared(prev), { replace: true });
  };
  const viewRetriedRuns = (ids: string[]) => {
    clearSelection();
    setSearchParams({
      [RUN_IDS_QUERY_PARAM]: ids,
      [LIMIT_QUERY_PARAM]: ids.length.toString(),
    });
  };

  const openRun = (run: FlowRun, newWindow: boolean) => {
    const path = authenticationSession.appendProjectRoutePrefix(
      `/runs/${run.id}`,
    );
    if (newWindow) {
      openNewWindow(path);
    } else {
      navigate(path);
    }
  };

  const handleRetried = (results: FlowRunWithRetryError[]) => {
    const failed = results.filter(
      (run): run is Required<FlowRunWithRetryError> => !!run.error,
    );
    const succeededIds = results
      .filter((run) => !run.error)
      .map((run) => run.id);
    if (succeededIds.length > 0) {
      toast.success(t('runsRetriedNote', { runsCount: succeededIds.length }), {
        duration: 8000,
        action: {
          label: t('View'),
          onClick: () => viewRetriedRuns(succeededIds),
        },
      });
    }
    if (failed.length > 0) {
      setFailedRetryRuns(failed);
      toast.error(t('runsFailedToRetry', { count: failed.length }), {
        duration: Infinity,
        closeButton: true,
        action: {
          label: t('More'),
          onClick: () => setFailedRetryDialogOpen(true),
        },
      });
    }
  };

  const startBulkAction = (kind: RunActionKind) =>
    setPendingAction({
      kind,
      target: {
        type: 'selection',
        selection,
        rows: runsSelection.knownRows({ selection, runs }),
        searchParams: new URLSearchParams(searchParams),
      },
    });

  const retryRuns = (targets: FlowRun[]) => {
    const rows = targets.map(runsSelection.toRow);
    setPendingAction({
      kind: 'retry-failed-step',
      target: {
        type: 'selection',
        selection: { mode: 'some', rows },
        rows,
        searchParams: new URLSearchParams(searchParams),
      },
    });
  };

  const askAssistant = () => {
    const selected = runsSelection.knownRows({ selection, runs });
    const names = new Map(runs.map((run) => [run.id, run]));
    assistantActions.askAbout({
      context: {
        kind: 'runs',
        label:
          selection.mode === 'all'
            ? t('All matching runs')
            : t(
                '{count, plural, =1 {1 selected run} other {# selected runs}}',
                { count: selected.length },
              ),
        items: selected.map((row) => ({
          id: row.id,
          name: names.get(row.id)?.flowVersion?.displayName ?? row.id,
          type: row.status,
        })),
      },
    });
  };

  const emptyKind: RunsEmptyStateKind = hasActiveFilters
    ? 'filtered'
    : anyRun && anyRun.data.length > 0
    ? 'period'
    : 'first-run';

  const listState = isLoadingError ? (
    <DataFetchErrorState entity={t('runs')} onRetry={refetch} />
  ) : isProbing && !hasActiveFilters ? null : (
    <RunsEmptyState
      kind={emptyKind}
      canReadFlow={canReadFlow}
      activeFilters={runsFilters.activeFilterNames(searchParams)}
      onClearFilters={clearFilters}
    />
  );

  const pageIsFull = runs.length >= filters.limit || !!data?.next;
  const canSelectAll =
    selection.mode === 'some' &&
    !isViewingRetried &&
    pageIsFull &&
    runsSelection.pageState({ selection, runs }) === true;

  return (
    <div className="flex flex-col">
      {!runsSelection.isEmpty(selection) ? (
        <RunsBulkBar
          selection={selection}
          rows={runsSelection.knownRows({ selection, runs })}
          canSelectAll={canSelectAll}
          canWriteRun={canWriteRun}
          onSelectAll={() => setSelection({ mode: 'all', excluded: [] })}
          onClear={clearSelection}
          onAction={startBulkAction}
          onAskAssistant={assistantAvailable ? askAssistant : undefined}
        />
      ) : isViewingRetried ? (
        <div className="flex min-h-14 items-center gap-2 px-4 py-3">
          <Button variant="outline" size="sm" onClick={clearFilters}>
            {t('Viewing retried runs ({count})', {
              count: retriedRunIds.length,
            })}
            <X />
          </Button>
        </div>
      ) : (
        <RunsToolbar flowOptions={flowOptions} hideClearFilters={isEmptyPage} />
      )}
      {isRefetchError && (
        <RefreshFailedNote updatedAt={dataUpdatedAt} className="px-4 pb-2" />
      )}
      {!canWriteRun && <ViewOnlyNote className="px-4 pb-2" />}
      {notice?.({ runs, retry: retryRuns })}
      <RunsList
        runs={runs}
        isLoading={isLoading || !hasDateRange}
        state={listState}
        selection={selection}
        canViewInternalError={canViewInternalError}
        canWriteRun={canWriteRun}
        canReadFlow={canReadFlow}
        onSelectionChange={setSelection}
        onOpenRun={openRun}
        onViewError={setErrorDialogRun}
        onAction={(run, kind) =>
          setPendingAction({ kind, target: { type: 'run', run } })
        }
      />
      {!isViewingRetried && (data?.next || data?.previous) && (
        <RunsPager
          next={data?.next ?? undefined}
          previous={data?.previous ?? undefined}
          limit={filters.limit}
          onChange={(update) => {
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                if (update.cursor) {
                  next.set(CURSOR_QUERY_PARAM, update.cursor);
                } else {
                  next.delete(CURSOR_QUERY_PARAM);
                }
                if (update.limit) {
                  next.set(LIMIT_QUERY_PARAM, String(update.limit));
                }
                return next;
              },
              { replace: true },
            );
          }}
        />
      )}
      <RunActionDialog
        key={pendingAction ? pendingAction.kind : 'none'}
        action={pendingAction}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
        onRetried={handleRetried}
        onDone={() => {
          if (pendingAction?.target.type === 'selection') {
            clearSelection();
          }
          refetch();
        }}
      />
      <FailedRetryRunsDialog
        open={failedRetryDialogOpen}
        onOpenChange={setFailedRetryDialogOpen}
        failedRuns={failedRetryRuns}
      />
      <FailedStepDialog
        run={errorDialogRun}
        open={errorDialogRun !== null}
        onOpenChange={(open) => {
          if (!open) setErrorDialogRun(null);
        }}
      />
    </div>
  );
};

function RunsPager({ next, previous, limit, onChange }: RunsPagerProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 px-4 py-4 text-sm">
      <div className="flex items-center gap-2">
        <span className="whitespace-nowrap text-gray-11">
          {t('Rows per page')}
        </span>
        <Select
          value={String(limit)}
          onValueChange={(value) =>
            onChange({ cursor: undefined, limit: Number(value) })
          }
        >
          <SelectTrigger
            size="sm"
            className="w-[70px]"
            aria-label={t('Rows per page')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent side="top">
            {PAGE_SIZE_OPTIONS.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={!previous}
          onClick={() => onChange({ cursor: previous })}
        >
          <ChevronLeft />
          {t('Previous')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!next}
          onClick={() => onChange({ cursor: next })}
        >
          {t('Next')}
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

const RUNNING_POLL_MS = 15 * 1000;

type RunsTableProps = {
  notice?: (props: {
    runs: FlowRun[];
    retry: (runs: FlowRun[]) => void;
  }) => React.ReactNode;
};

type RunsPagerProps = {
  next: string | undefined;
  previous: string | undefined;
  limit: number;
  onChange: (update: { cursor?: string; limit?: number }) => void;
};
