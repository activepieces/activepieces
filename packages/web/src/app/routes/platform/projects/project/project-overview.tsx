import { isNil } from '@activepieces/core-utils';
import { ApEdition, ApFlagId, ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import { Activity, Clock, Mail, Users, Workflow } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { SettingsPanel, StatCard, StatGrid } from '@/app/components/admin';
import { MemberRowData } from '@/app/components/project-settings/members/columns';
import {
  memberRowUtils,
  useMemberRows,
} from '@/app/components/project-settings/members/use-member-rows';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FormattedDate } from '@/components/custom/formatted-date';
import { UserAvatar } from '@/components/custom/user-avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { globalConnectionsQueries } from '@/features/connections';
import { flowRunQueries } from '@/features/flow-runs';
import { membersProject } from '@/features/members';
import { pieceSetQueries } from '@/features/piece-sets';
import { workerGroupsLock } from '@/features/platform-admin';
import { gitSyncHooks } from '@/features/project-releases';
import { projectConcurrentJobs } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { projectLookups } from './project-lookups';

export function ProjectOverview({
  project,
  showMembers,
}: {
  project: ProjectWithLimits;
  showMembers: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <ProjectStats project={project} showMembers={showMembers} />
      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <SetupPanel project={project} />
        {showMembers && <MembersPreview />}
      </div>
    </div>
  );
}

function ProjectStats({
  project,
  showMembers,
}: {
  project: ProjectWithLimits;
  showMembers: boolean;
}) {
  const { analytics, plan } = project;
  const runStats = flowRunQueries.useRunStats({
    projectId: project.id,
    preset: '30days',
    poll: false,
  });
  const runs = {
    isLoading: runStats.isLoading,
    isError: runStats.isError,
    total: runStats.total,
    failed:
      runStats.categories.find((category) => category.label === 'Failed')
        ?.count ?? 0,
  };
  const lastEdit = analytics.lastFlowUpdated;

  return (
    <StatGrid columns={showMembers ? 4 : 3}>
      <StatCard
        icon={<Workflow />}
        label={t('Active flows')}
        value={analytics.activeFlows}
        hint={
          isNil(plan.activeFlowsLimit)
            ? t('of {total} flows · no limit', { total: analytics.totalFlows })
            : t('of {total} flows · limit {limit}', {
                total: analytics.totalFlows,
                limit: plan.activeFlowsLimit,
              })
        }
      />
      {showMembers && <MembersStatCard />}
      <StatCard
        icon={<Activity />}
        label={t('Runs, last 30 days')}
        value={
          runs.isLoading ? (
            <Skeleton className="h-9 w-24" />
          ) : runs.isError ? (
            '-'
          ) : (
            runs.total.toLocaleString()
          )
        }
        hint={<RunsHint runs={runs} />}
      />
      <StatCard
        icon={<Clock />}
        label={t('Last flow edit')}
        value={
          isNil(lastEdit)
            ? analytics.totalFlows === 0
              ? t('Never')
              : '-'
            : formatUtils.formatDateToAgo(new Date(lastEdit))
        }
        hint={
          isNil(lastEdit) ? (
            analytics.totalFlows === 0 && t('No flows yet')
          ) : (
            <FormattedDate date={new Date(lastEdit)} />
          )
        }
      />
    </StatGrid>
  );
}

function MembersStatCard() {
  const { rows, isLoading, isError } = useMemberRows();
  return (
    <StatCard
      icon={<Users />}
      label={t('Members')}
      value={
        isLoading ? (
          <Skeleton className="h-9 w-16" />
        ) : isError ? (
          '-'
        ) : (
          rows.length
        )
      }
    />
  );
}

function RunsHint({
  runs,
}: {
  runs: { isLoading: boolean; isError: boolean; total: number; failed: number };
}) {
  if (runs.isLoading) {
    return <Skeleton className="h-4 w-16" />;
  }
  if (runs.isError) {
    return t("Couldn't load runs");
  }
  if (runs.total === 0) {
    return t('No runs yet');
  }
  if (runs.failed === 0) {
    return t('None failed');
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-1.5 rounded-full bg-danger-9" />
      {t('{failed} failed', { failed: runs.failed.toLocaleString() })}
    </span>
  );
}

function SetupPanel({ project }: { project: ProjectWithLimits }) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const pieceSet = pieceSetQueries.useProjectPieceSet(project.id);
  const workerGroup = projectLookups.useWorkerGroupName(
    project.workerGroupId ?? null,
  );
  const concurrentJobs = projectConcurrentJobs.useSetting();
  const connections = globalConnectionsQueries.useGlobalConnections({
    request: { limit: 9999 },
    extraKeys: [],
  });
  const git = gitSyncHooks.useGitSync(
    project.id,
    platform.plan.environmentsEnabled,
  );
  const showWorkerGroup =
    workerGroupsLock.reason({ edition, plan: platform.plan }) === null;
  const sharedConnections = (connections.data?.data ?? []).filter(
    (connection) => connection.projectIds.includes(project.id),
  );

  return (
    <SettingsPanel
      title={t('Setup')}
      className="w-full min-w-0 flex-[3]"
      action={
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link to={`/platform/projects/${project.id}/settings`}>
            {t('Edit in Settings')}
          </Link>
        </Button>
      }
      flush
    >
      {platform.plan.managePiecesEnabled && (
        <SetupRow
          label={t('Piece set')}
          value={pieceSet.data?.name}
          loading={pieceSet.isLoading}
          failed={pieceSet.isError}
        />
      )}
      {showWorkerGroup && (
        <SetupRow
          label={t('Worker group')}
          value={workerGroup.name}
          loading={workerGroup.isLoading}
          failed={workerGroup.isError}
        />
      )}
      {concurrentJobs.shown && (
        <SetupRow
          label={t('Max concurrent jobs')}
          value={project.maxConcurrentJobs}
          empty={concurrentJobs.placeholder}
        />
      )}
      {platform.plan.billedTeamProjectsLimit !== 0 && (
        <SetupRow
          label={t('Active flows limit')}
          value={project.plan.activeFlowsLimit}
          empty={t('Unlimited')}
        />
      )}
      {platform.plan.globalConnectionsEnabled && (
        <SetupRow
          label={t('Global connections')}
          value={
            sharedConnections.length > 0
              ? `${sharedConnections.length} · ${listNames(
                  sharedConnections.map((connection) => connection.displayName),
                )}`
              : null
          }
          empty={t('None')}
          loading={connections.isLoading}
          failed={connections.isError}
        />
      )}
      {platform.plan.embeddingEnabled && (
        <SetupRow
          label={t('External ID')}
          value={project.externalId}
          empty={t('Not set')}
          muted
        />
      )}
      {platform.plan.environmentsEnabled && (
        <>
          <SetupRow
            label={t('Sensitive project')}
            value={project.sensitive ? t('On') : t('Off')}
          />
          <SetupRow
            label={t('Environments')}
            value={
              git.gitSync
                ? t('Connected · {branch}', { branch: git.gitSync.branch })
                : null
            }
            empty={t('Not connected to Git')}
            loading={git.isLoading}
            failed={git.isError}
            muted
          />
        </>
      )}
    </SettingsPanel>
  );
}

function SetupRow({
  label,
  value,
  empty,
  muted = false,
  loading = false,
  failed = false,
}: {
  label: string;
  value: ReactNode;
  empty?: string;
  muted?: boolean;
  loading?: boolean;
  failed?: boolean;
}) {
  const isEmpty = isNil(value) || value === '';
  return (
    <div className="flex items-baseline gap-4 px-5 py-3 text-sm">
      <span className="w-48 shrink-0 text-gray-11">{label}</span>
      {loading ? (
        <Skeleton className="h-4 w-32 self-center" />
      ) : (
        <span
          className={cn(
            'min-w-0 truncate text-gray-12',
            isEmpty && muted && 'text-gray-10',
          )}
        >
          {failed ? '-' : isEmpty ? empty ?? '-' : value}
        </span>
      )}
    </div>
  );
}

function MembersPreview() {
  const projectId = membersProject.useProjectId();
  const { rows: memberRows, isLoading, isError, refetch } = useMemberRows();
  const rows = memberRows.slice(0, MEMBERS_PREVIEW_LIMIT).map(previewRow);

  return (
    <SettingsPanel
      title={t('Members')}
      className="w-full min-w-0 flex-[2]"
      action={
        <Button variant="link" size="sm" className="h-auto p-0" asChild>
          <Link to={`/platform/projects/${projectId}/members`}>
            {t('View all')}
          </Link>
        </Button>
      }
      flush
    >
      {isLoading &&
        [0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-3 px-5 py-3">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="h-4 w-40" />
          </div>
        ))}
      {isError && (
        <DataFetchErrorState
          entity={t('members')}
          onRetry={refetch}
          className="py-8"
        />
      )}
      {!isLoading && !isError && rows.length === 0 && (
        <p className="px-5 py-4 text-sm text-gray-11">
          {t('No one has been added to this project.')}
        </p>
      )}
      {!isError &&
        rows.map((row) => (
          <div key={row.id} className="flex items-center gap-3 px-5 py-3">
            {row.avatar}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-gray-12">
                {row.title}
              </span>
              <span className="truncate text-xs text-gray-11">
                {row.subtitle}
              </span>
            </div>
            <span className="shrink-0 text-sm text-gray-11">{row.role}</span>
          </div>
        ))}
    </SettingsPanel>
  );
}

function listNames(names: string[]): string {
  const shown = names.slice(0, 2).join(', ');
  const rest = names.length - 2;
  return rest > 0 ? `${shown}, +${rest}` : shown;
}

function previewRow(row: MemberRowData): PreviewRow {
  if (row.type === 'invitation') {
    return {
      id: row.id,
      avatar: (
        <span className="flex size-8 items-center justify-center rounded-full bg-gray-3 text-gray-11">
          <Mail className="size-4" />
        </span>
      ),
      title: row.data.email,
      subtitle: t('Invited {when}', {
        when: formatUtils.formatDateToAgo(new Date(row.data.created)),
      }),
      role: memberRowUtils.roleName(row),
    };
  }
  const user = row.type === 'member' ? row.data.user : row.data;
  const name = `${user.firstName} ${user.lastName}`;
  return {
    id: row.id,
    avatar: (
      <UserAvatar name={name} email={user.email} size={32} disableTooltip />
    ),
    title: name,
    subtitle: user.email,
    role: memberRowUtils.roleName(row),
  };
}

const MEMBERS_PREVIEW_LIMIT = 5;

type PreviewRow = {
  id: string;
  avatar: ReactNode;
  title: string;
  subtitle: string;
  role: string;
};
