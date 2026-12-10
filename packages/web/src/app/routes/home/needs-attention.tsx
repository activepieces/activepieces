import { Permission } from '@activepieces/core-utils';
import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  FlowApprovalRequestState,
  FlowRun,
  FlowRunStatus,
  PlatformRole,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { CircleCheck, Clock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import {
  getEditReason,
  useConnectionActions,
} from '@/app/routes/connections/connection-actions';
import { ConnectionFixButton } from '@/app/routes/connections/connection-cells';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFailedRunsToday } from '@/features/automations/hooks/use-failed-runs-today';
import {
  appConnectionsQueries,
  appConnectionUtils,
} from '@/features/connections';
import { flowApprovalsHooks } from '@/features/flow-approvals';
import { flowRunUtils, flowRunsApi } from '@/features/flow-runs';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';

import { AttentionRow, AttentionRowSkeleton } from './attention-row';
import { HomeSection } from './home-section';

export function useNeedsAttentionVisible(): boolean {
  const access = useAttentionAccess();
  return access.runs || access.connections || access.approvals;
}

export function NeedsAttention({
  projectId,
  hideWhenHealthy,
}: {
  projectId: string;
  hideWhenHealthy: boolean;
}) {
  const access = useAttentionAccess();
  const failed = useFailedRunsToday({ projectId, enabled: access.runs });
  const queued = useStuckQueuedRuns({ projectId, enabled: access.runs });
  const connections = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      status: [AppConnectionStatus.ERROR, AppConnectionStatus.MISSING],
      limit: CONNECTIONS_LIMIT,
    },
    extraKeys: ['home-needs-attention', projectId],
    enabled: access.connections,
  });
  const approvals = flowApprovalsHooks.usePendingApprovalsBadge();
  const { requestReconnect, dialogs } = useConnectionActions({
    access: access.connectionAccess,
    projectId,
    onChanged: () => {
      connections.refetch().catch(() => undefined);
    },
  });

  const failedFlows = access.runs ? groupFailedRuns(failed.runs) : [];
  const brokenConnections = access.connections
    ? (connections.data?.data ?? []).filter(
        (connection) => connection.status !== AppConnectionStatus.ACTIVE,
      )
    : [];
  const pendingApprovals = access.approvals
    ? approvals.data?.data.length ?? 0
    : 0;
  const queuedCount = access.runs ? queued.data?.length ?? 0 : 0;

  const errors = [
    access.runs &&
      (failed.isLoadingError || queued.isLoadingError) && {
        key: 'runs',
        entity: t('runs'),
        retry: () =>
          Promise.all([failed.refetch(), queued.refetch()]).then(
            () => undefined,
          ),
      },
    access.connections &&
      connections.isLoadingError && {
        key: 'connections',
        entity: t('connections'),
        retry: () => connections.refetch().then(() => undefined),
      },
    access.approvals &&
      approvals.isLoadingError && {
        key: 'approvals',
        entity: t('approvals'),
        retry: () => approvals.refetch().then(() => undefined),
      },
  ].filter((error) => !!error);

  const fixedRows =
    (pendingApprovals > 0 ? 1 : 0) + (queuedCount > 0 ? 1 : 0) + errors.length;
  const slots = Math.max(MAX_ROWS - fixedRows, 0);
  const connectionSlots = Math.min(
    brokenConnections.length,
    slots,
    failedFlows.length > 0 ? Math.max(slots - failedFlows.length, 1) : slots,
  );
  const failedSlots = Math.min(failedFlows.length, slots - connectionSlots);
  const shownFailed = failedFlows.slice(0, failedSlots);
  const shownConnections = brokenConnections.slice(0, connectionSlots);
  const moreFailed = failedFlows.length > shownFailed.length;
  const moreConnections = brokenConnections.length > shownConnections.length;

  const isLoading =
    (access.runs && (failed.isLoading || queued.isLoading)) ||
    (access.connections && connections.isLoading) ||
    (access.approvals && approvals.isLoading);

  const rowCount = shownFailed.length + shownConnections.length + fixedRows;
  if (hideWhenHealthy && !isLoading && rowCount === 0) {
    return null;
  }

  const runsLink = (params: [string, string][]) =>
    authenticationSession.appendProjectRoutePrefix(
      `/runs?${new URLSearchParams(params)}`,
    );

  return (
    <HomeSection title={t('Needs attention')}>
      {isLoading ? (
        <>
          <ul>
            {Array.from({ length: MAX_ROWS }).map((_, index) => (
              <AttentionRowSkeleton key={index} />
            ))}
          </ul>
          <div className="flex h-8 items-end px-4">
            <Skeleton className="h-4 w-36" />
          </div>
        </>
      ) : rowCount === 0 ? (
        <p className="flex items-center gap-2 border-b border-gray-6 px-4 py-4 text-sm text-gray-11">
          <CircleCheck
            className={cn(
              'size-4 shrink-0',
              statusColors.of(FlowRunStatus.SUCCEEDED).text,
            )}
            aria-hidden
          />
          {access.runs
            ? t('No failed runs today')
            : t('Nothing needs attention')}
        </p>
      ) : (
        <ul>
          {shownFailed.map((item) => (
            <AttentionRow
              key={item.flowId}
              icon={flowRunUtils.getStatusIcon(FlowRunStatus.FAILED)}
              iconClassName={statusColors.of(FlowRunStatus.FAILED).text}
              title={item.latest.flowVersion?.displayName || t('Untitled')}
              meta={failedMeta(item)}
              action={
                <Button asChild size="xs" variant="outline">
                  <Link
                    to={authenticationSession.appendProjectRoutePrefix(
                      `/runs/${item.latest.id}`,
                    )}
                  >
                    {t('View run')}
                  </Link>
                </Button>
              }
            />
          ))}
          {shownConnections.map((connection) => (
            <AttentionRow
              key={connection.id}
              icon={appConnectionUtils.getStatusIcon(connection.status)}
              iconClassName={statusColors.of(connection.status).text}
              title={connection.displayName}
              meta={connectionMeta(connection)}
              action={
                <ConnectionFixButton
                  connection={connection}
                  disabledReason={getEditReason({
                    connection,
                    access: access.connectionAccess,
                  })}
                  onFix={() => requestReconnect(connection)}
                />
              }
            />
          ))}
          {pendingApprovals > 0 && (
            <AttentionRow
              icon={ShieldCheck}
              iconClassName={
                statusColors.of(FlowApprovalRequestState.PENDING).text
              }
              title={
                pendingApprovals > MAX_COUNTED_APPROVALS
                  ? t('More than 10 flows wait for approval')
                  : t(
                      '{count, plural, one {# flow waits for approval} other {# flows wait for approval}}',
                      { count: pendingApprovals },
                    )
              }
              action={
                <Button asChild size="xs" variant="outline">
                  <Link
                    to={authenticationSession.appendProjectRoutePrefix(
                      '/approvals',
                    )}
                  >
                    {t('Review')}
                  </Link>
                </Button>
              }
            />
          )}
          {queuedCount > 0 && (
            <AttentionRow
              icon={Clock}
              iconClassName={statusColors.of(FlowRunStatus.QUEUED).text}
              title={t(
                '{count, plural, one {# run queued for over 10 min} other {# runs queued for over 10 min}}',
                { count: queuedCount },
              )}
              action={
                <Button asChild size="xs" variant="outline">
                  <Link
                    to={runsLink([
                      ['status', FlowRunStatus.QUEUED],
                      ['createdAfter', queued.range.since],
                      ['createdBefore', queued.range.until],
                    ])}
                  >
                    {t('View runs')}
                  </Link>
                </Button>
              }
            />
          )}
          {errors.map((error) => (
            <li
              key={error.key}
              className="flex min-h-14 items-center border-b border-gray-6 px-4 py-2"
            >
              <DataFetchErrorState
                variant="inline"
                entity={error.entity}
                onRetry={error.retry}
              />
            </li>
          ))}
        </ul>
      )}
      {(moreFailed || moreConnections) && !isLoading && (
        <div className="flex min-h-8 flex-wrap items-end gap-x-4 gap-y-1 px-4">
          {moreFailed && (
            <Link
              to={runsLink([
                ['status', FlowRunStatus.FAILED],
                ['createdAfter', failed.range.since],
                ['createdBefore', failed.range.until],
              ])}
              className="text-sm font-medium text-gray-11 underline-offset-4 hover:text-gray-12 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
            >
              {t('View all failed runs')}
            </Link>
          )}
          {moreConnections && (
            <Link
              to={`${authenticationSession.appendProjectRoutePrefix(
                '/connections',
              )}?${new URLSearchParams([
                ['status', AppConnectionStatus.ERROR],
                ['status', AppConnectionStatus.MISSING],
              ])}`}
              className="text-sm font-medium text-gray-11 underline-offset-4 hover:text-gray-12 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
            >
              {t('View all {count} connections that need attention', {
                count: brokenConnections.length,
              })}
            </Link>
          )}
        </div>
      )}
      {dialogs}
    </HomeSection>
  );
}

function useAttentionAccess() {
  const { checkAccess, isFetchingProjectRole } = useAuthorization();
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const isPlatformAdmin =
    userHooks.getCurrentUserPlatformRole() === PlatformRole.ADMIN;
  return {
    runs: checkAccess(Permission.READ_RUN),
    connections: checkAccess(Permission.READ_APP_CONNECTION),
    approvals:
      platform.plan.environmentsEnabled &&
      !!project.sensitive &&
      !isFetchingProjectRole &&
      checkAccess(Permission.PUBLISH_SENSITIVE_FLOW_ACCESS),
    connectionAccess: {
      canWrite: checkAccess(Permission.WRITE_APP_CONNECTION),
      canReplace: false,
      showReplace: false,
      isPlatformAdmin,
    },
  };
}

function useStuckQueuedRuns({
  projectId,
  enabled,
}: {
  projectId: string;
  enabled: boolean;
}) {
  // Same window as the "View runs" link, so the count matches the list.
  const [range] = useState(() => ({
    since: dayjs()
      .subtract(QUEUED_LOOKBACK_DAYS, 'day')
      .startOf('day')
      .toISOString(),
    until: dayjs().subtract(STUCK_AFTER_MINUTES, 'minute').toISOString(),
  }));
  const query = useQuery({
    queryKey: ['home-queued-runs', projectId, range.until],
    queryFn: async () => {
      const page = await flowRunsApi.list({
        projectId,
        status: [FlowRunStatus.QUEUED],
        createdAfter: range.since,
        createdBefore: range.until,
        limit: QUEUED_LIMIT,
      });
      return page.data.filter(
        (run) =>
          run.status === FlowRunStatus.QUEUED &&
          dayjs(run.created).isBefore(range.until),
      );
    },
    enabled,
    staleTime: 60_000,
  });
  return { ...query, range };
}

function groupFailedRuns(runs: FlowRun[]): FailedFlow[] {
  const byFlow = new Map<string, FailedFlow>();
  for (const run of runs) {
    const current = byFlow.get(run.flowId);
    if (!current) {
      byFlow.set(run.flowId, { flowId: run.flowId, latest: run, count: 1 });
      continue;
    }
    byFlow.set(run.flowId, {
      ...current,
      latest: dayjs(run.created).isAfter(current.latest.created)
        ? run
        : current.latest,
      count: current.count + 1,
    });
  }
  return [...byFlow.values()].sort(
    (a, b) =>
      b.count - a.count || dayjs(b.latest.created).diff(a.latest.created),
  );
}

function failedMeta({ count, latest }: FailedFlow): string {
  const step = latest.failedStep?.displayName;
  if (step) {
    return t('Failed · {count} today, last at {step}', { count, step });
  }
  return t('Failed · {count} today', { count });
}

function connectionMeta(connection: AppConnectionWithoutSensitiveData) {
  const status = appConnectionUtils.getStatusLabel(connection.status);
  if (connection.scope !== AppConnectionScope.PLATFORM) {
    return status;
  }
  return t('{status} · {projects}', {
    status,
    projects: t('projectCount', { count: connection.projectIds.length }),
  });
}

const MAX_ROWS = 5;
const MAX_COUNTED_APPROVALS = 10;
const CONNECTIONS_LIMIT = 100;
const QUEUED_LIMIT = 100;
const STUCK_AFTER_MINUTES = 10;
const QUEUED_LOOKBACK_DAYS = 30;

type FailedFlow = {
  flowId: string;
  latest: FlowRun;
  count: number;
};
