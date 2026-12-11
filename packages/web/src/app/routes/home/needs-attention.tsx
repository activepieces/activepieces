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
import {
  CircleCheck,
  Clock,
  LucideIcon,
  MessageCircleQuestion,
  ShieldCheck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  getEditReason,
  useConnectionActions,
} from '@/app/routes/connections/connection-actions';
import { ConnectionFixButton } from '@/app/routes/connections/connection-cells';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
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
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { statusColors } from '@/lib/status-colors';
import { cn } from '@/lib/utils';
import { assistantActions } from '@/features/assistant/assistant-actions';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';

import { AccessRequestDialog, accessSentence } from './access-request-dialog';
import { AccessRequest, assistantInbox } from './assistant-inbox';
import { AttentionRow, AttentionRowSkeleton } from './attention-row';
import { HomeSection, SectionLink } from './home-section';

export function useNeedsAttentionVisible(): boolean {
  const access = useAttentionAccess();
  return access.runs || access.connections || access.approvals;
}

export function NeedsAttention({
  projectId,
  hideWhenHealthy,
  limit,
}: {
  projectId: string;
  hideWhenHealthy: boolean;
  limit: number | null;
}) {
  const navigate = useNavigate();
  const access = useAttentionAccess();
  const aiOn = useAssistantAvailable();
  const [reviewing, setReviewing] = useState<AccessRequest | null>(null);
  const failed = useFailedRunsToday({ projectId, enabled: access.runs });
  const queued = useStuckQueuedRuns({ projectId, enabled: access.runs });
  const inbox = assistantInbox.useAssistantInbox({ projectId, enabled: true });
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

  const canFix = aiOn && access.writeFlows;
  const fixes = canFix ? inbox.data?.proposedFixes ?? [] : [];
  const questions = aiOn ? inbox.data?.aiQuestions ?? [] : [];
  const accessRequests = access.members ? inbox.data?.accessRequests ?? [] : [];
  const failedFlows = access.runs ? groupFailedRuns(failed.runs) : [];
  const failingFlowIds = new Set(failedFlows.map((item) => item.flowId));
  const fixFor = (flowId: string) => fixes.find((fix) => fix.flowId === flowId);
  const brokenConnections = access.connections
    ? (connections.data?.data ?? []).filter(
        (connection) => connection.status !== AppConnectionStatus.ACTIVE,
      )
    : [];
  const pendingApprovals = access.approvals
    ? approvals.data?.data.length ?? 0
    : 0;
  const queuedCount = access.runs ? queued.data?.length ?? 0 : 0;

  const openRun = (runId: string) =>
    navigate(authenticationSession.appendProjectRoutePrefix(`/runs/${runId}`));
  const fixWithAssistant = ({
    runId,
    flowName,
    fixChatId,
  }: {
    runId: string;
    flowName: string;
    fixChatId: string | null;
  }) => {
    openRun(runId);
    if (fixChatId) {
      assistantActions.openChat({ chatId: fixChatId });
      return;
    }
    assistantActions.ask({
      prompt: t('Why did {flow} fail, and how do I fix it?', {
        flow: flowName,
      }),
      context: { kind: 'run', id: runId, label: flowName },
    });
  };

  const failedRows: Row[] = failedFlows.map((item) => {
    const flowName = item.latest.flowVersion?.displayName || t('Untitled');
    const fix = fixFor(item.flowId);
    return {
      key: `failed-${item.flowId}`,
      icon: flowRunUtils.getStatusIcon(FlowRunStatus.FAILED),
      iconClassName: statusColors.of(FlowRunStatus.FAILED).text,
      title: flowName,
      meta: fix
        ? t('{failed} · Fix ready: {summary}', {
            failed: failedMeta(item),
            summary: fix.summary,
          })
        : failedMeta(item),
      action: canFix ? (
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            fixWithAssistant({
              runId: item.latest.id,
              flowName,
              fixChatId: fix?.chatId ?? null,
            })
          }
        >
          {fix ? t('Review fix') : t('Fix')}
        </Button>
      ) : (
        <Button
          size="xs"
          variant="outline"
          onClick={() => openRun(item.latest.id)}
        >
          {t('View run')}
        </Button>
      ),
    };
  });
  const fixRows: Row[] = fixes
    .filter((fix) => !failingFlowIds.has(fix.flowId))
    .map((fix) => ({
      key: `fix-${fix.id}`,
      icon: Wrench,
      iconClassName: 'text-gray-11',
      title: fix.flowName,
      meta: t('Fix ready: {summary}', { summary: fix.summary }),
      action: (
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            fixWithAssistant({
              runId: fix.runId,
              flowName: fix.flowName,
              fixChatId: fix.chatId,
            })
          }
        >
          {t('Review fix')}
        </Button>
      ),
    }));
  const connectionRows: Row[] = brokenConnections.map((connection) => ({
    key: `connection-${connection.id}`,
    icon: appConnectionUtils.getStatusIcon(connection.status),
    iconClassName: statusColors.of(connection.status).text,
    title: connection.displayName,
    meta: connectionMeta(connection),
    action: (
      <ConnectionFixButton
        connection={connection}
        disabledReason={getEditReason({
          connection,
          access: access.connectionAccess,
        })}
        onFix={() => requestReconnect(connection)}
      />
    ),
  }));
  const questionRows: Row[] = questions.map((question) => ({
    key: `question-${question.id}`,
    icon: MessageCircleQuestion,
    iconClassName: 'text-gray-11',
    title: question.question,
    meta: t('The Assistant asks · {chat}', { chat: question.chatTitle }),
    action: (
      <Button
        size="xs"
        variant="outline"
        onClick={() => assistantActions.openChat({ chatId: question.chatId })}
      >
        {t('Answer')}
      </Button>
    ),
  }));
  const accessRows: Row[] = accessRequests.map((request) => ({
    key: `access-${request.id}`,
    icon: UserPlus,
    iconClassName: 'text-gray-11',
    title: t('{name} asks for access to {resource}', {
      name: assistantInbox.requesterName(request),
      resource: request.resourceName,
    }),
    meta: request.message ?? accessSentence(request),
    action: (
      <Button size="xs" variant="outline" onClick={() => setReviewing(request)}>
        {t('Review')}
      </Button>
    ),
  }));
  const approvalRows: Row[] =
    pendingApprovals > 0
      ? [
          {
            key: 'approvals',
            icon: ShieldCheck,
            iconClassName: statusColors.of(FlowApprovalRequestState.PENDING)
              .text,
            title:
              pendingApprovals > MAX_COUNTED_APPROVALS
                ? t('More than 10 flows wait for approval')
                : t(
                    '{count, plural, one {# flow waits for approval} other {# flows wait for approval}}',
                    { count: pendingApprovals },
                  ),
            action: (
              <Button asChild size="xs" variant="outline">
                <Link
                  to={authenticationSession.appendProjectRoutePrefix(
                    '/approvals',
                  )}
                >
                  {t('Review')}
                </Link>
              </Button>
            ),
          },
        ]
      : [];
  const queuedRows: Row[] =
    queuedCount > 0
      ? [
          {
            key: 'queued',
            icon: Clock,
            iconClassName: statusColors.of(FlowRunStatus.QUEUED).text,
            title: t(
              '{count, plural, one {# run queued for over 10 min} other {# runs queued for over 10 min}}',
              { count: queuedCount },
            ),
            action: (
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
            ),
          },
        ]
      : [];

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

  const groups = [
    failedRows,
    fixRows,
    connectionRows,
    questionRows,
    accessRows,
    approvalRows,
    queuedRows,
  ];
  const total = groups.reduce((sum, group) => sum + group.length, 0);
  const shown = pickRows({
    groups,
    limit: limit === null ? total : Math.max(limit - errors.length, 0),
  });

  const isLoading =
    (access.runs && (failed.isLoading || queued.isLoading)) ||
    (access.connections && connections.isLoading) ||
    (access.approvals && approvals.isLoading) ||
    inbox.isLoading;

  const rowCount = shown.length + errors.length;
  if (hideWhenHealthy && !isLoading && rowCount === 0) {
    return null;
  }
  const hidden = total - shown.length;
  const skeletonRows = limit ?? MAX_ROWS;

  return (
    <HomeSection
      title={t('Needs attention')}
      hideHeader={limit === null}
      action={
        limit !== null &&
        hidden > 0 &&
        !isLoading && (
          <SectionLink
            to={authenticationSession.appendProjectRoutePrefix(
              routesThatRequireProjectId.homeAttention,
            )}
          >
            {t('See all {count}', { count: total })}
          </SectionLink>
        )
      }
    >
      {isLoading ? (
        <ul>
          {Array.from({ length: skeletonRows }).map((_, index) => (
            <AttentionRowSkeleton key={index} />
          ))}
        </ul>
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
          {shown.map((row) => (
            <AttentionRow
              key={row.key}
              icon={row.icon}
              iconClassName={row.iconClassName}
              title={row.title}
              meta={row.meta}
              action={row.action}
            />
          ))}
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
      {limit === null &&
        !isLoading &&
        (failedRows.length > 0 || connectionRows.length > 0) && (
          <div className="flex min-h-8 flex-wrap items-end gap-x-4 gap-y-1 px-4">
            {failedRows.length > 0 && (
              <SectionLink
                to={runsLink([
                  ['status', FlowRunStatus.FAILED],
                  ['createdAfter', failed.range.since],
                  ['createdBefore', failed.range.until],
                ])}
              >
                {t('View all failed runs')}
              </SectionLink>
            )}
            {connectionRows.length > 0 && (
              <SectionLink
                to={`${authenticationSession.appendProjectRoutePrefix(
                  '/connections',
                )}?${new URLSearchParams([
                  ['status', AppConnectionStatus.ERROR],
                  ['status', AppConnectionStatus.MISSING],
                ])}`}
              >
                {t('View connections that need attention')}
              </SectionLink>
            )}
          </div>
        )}
      {dialogs}
      <AccessRequestDialog
        projectId={projectId}
        request={reviewing}
        onOpenChange={(open) => {
          if (!open) setReviewing(null);
        }}
      />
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
    members:
      platform.plan.projectRolesEnabled &&
      checkAccess(Permission.WRITE_PROJECT_MEMBER),
    writeFlows: checkAccess(Permission.WRITE_FLOW),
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

function pickRows({
  groups,
  limit,
}: {
  groups: Row[][];
  limit: number;
}): Row[] {
  const firsts = groups.flatMap((group) => group.slice(0, 1)).slice(0, limit);
  const picked = new Set(firsts.map((row) => row.key));
  const rest = groups
    .flat()
    .filter((row) => !picked.has(row.key))
    .slice(0, Math.max(limit - firsts.length, 0));
  rest.forEach((row) => picked.add(row.key));
  return groups.flat().filter((row) => picked.has(row.key));
}

function runsLink(params: [string, string][]) {
  return authenticationSession.appendProjectRoutePrefix(
    `/runs?${new URLSearchParams(params)}`,
  );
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

type Row = {
  key: string;
  icon: LucideIcon;
  iconClassName: string;
  title: string;
  meta?: string;
  action: ReactNode;
};

type FailedFlow = {
  flowId: string;
  latest: FlowRun;
  count: number;
};
