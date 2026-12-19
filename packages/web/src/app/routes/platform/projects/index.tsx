import { isNil } from '@activepieces/core-utils';
import { ProjectType, ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import { LayoutGrid, MoreHorizontal, User } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import {
  SettingsBadge,
  SettingsColumn,
  SettingsFilterChip,
  SettingsPage,
  SettingsPageHeader,
  SettingsSearch,
  SettingsTable,
  SettingsToolbar,
} from '@/app/components/settings';
import { FormattedDate } from '@/components/custom/formatted-date';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LockedFeatureUsage } from '@/features/billing';
import { globalConnectionsQueries } from '@/features/connections/hooks/global-connections-hooks';
import {
  CreateProjectButton,
  projectCollectionUtils,
} from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

export default function ProjectsPage() {
  const { platform } = platformHooks.useCurrentPlatform();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [pageIndex, setPageIndex] = useState(0);

  const displayName = searchParams.get('displayName') ?? '';
  const typeFilter = searchParams
    .getAll('type')
    .filter((type): type is ProjectType =>
      Object.values(ProjectType).includes(type as ProjectType)
    );

  const { data: allProjects } = projectCollectionUtils.useAllPlatformProjects({
    displayName: displayName || undefined,
    type: typeFilter.length > 0 ? typeFilter : undefined,
  });
  const { data: globalConnectionsPage } =
    globalConnectionsQueries.useGlobalConnections({
      request: { limit: 9999 },
      extraKeys: [],
    });
  const globalConnectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const connection of globalConnectionsPage?.data ?? []) {
      for (const projectId of connection.projectIds) {
        counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
      }
    }
    return counts;
  }, [globalConnectionsPage?.data]);

  const teamProjectsCount = allProjects.filter(
    (project) => project.type === ProjectType.TEAM
  ).length;

  const updateParam = (key: string, values: string[]) => {
    setPageIndex(0);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(key);
        values.filter(Boolean).forEach((value) => next.append(key, value));
        return next;
      },
      { replace: true }
    );
  };

  const openProject = async (project: ProjectWithLimits) => {
    await projectCollectionUtils.setCurrentProject(project.id);
    navigate(authenticationSession.appendProjectRoutePrefix('/automations'));
  };

  const columns: SettingsColumn<ProjectWithLimits>[] = [
    {
      id: 'name',
      header: t('Name'),
      cell: (project) => (
        <span className="flex min-w-0 items-center gap-2.5">
          {project.type === ProjectType.PERSONAL ? (
            <User className="size-4 shrink-0 text-gray-9" />
          ) : (
            <LayoutGrid className="size-4 shrink-0 text-gray-9" />
          )}
          <span className="truncate">{project.displayName}</span>
        </span>
      ),
    },
    {
      id: 'type',
      header: t('Type'),
      width: 120,
      cell: (project) => (
        <SettingsBadge>{TYPE_LABEL[project.type]()}</SettingsBadge>
      ),
    },
    {
      id: 'users',
      header: t('Active users'),
      align: 'right',
      width: 120,
      cell: (project) => project.analytics.activeUsers,
    },
    {
      id: 'flows',
      header: t('Active flows'),
      align: 'right',
      width: 120,
      cell: (project) => project.analytics.activeFlows,
    },
    ...(platform.plan.embeddingEnabled
      ? [
          {
            id: 'externalId',
            header: t('External ID'),
            width: 150,
            cell: (project: ProjectWithLimits) =>
              isNil(project.externalId) || project.externalId === '' ? (
                <span className="text-gray-9">—</span>
              ) : (
                project.externalId
              ),
          },
        ]
      : []),
    ...(platform.plan.globalConnectionsEnabled
      ? [
          {
            id: 'globalConnections',
            header: t('Global connections'),
            align: 'right' as const,
            width: 160,
            cell: (project: ProjectWithLimits) =>
              globalConnectionCounts.get(project.id) ?? 0,
          },
        ]
      : []),
    {
      id: 'created',
      header: <span className="pl-4">{t('Created')}</span>,
      width: 150,
      cell: (project) => (
        <span className="pl-4">
          <FormattedDate date={new Date(project.created)} />
        </span>
      ),
    },
  ];

  const total = allProjects.length;
  const start = pageIndex * PAGE_SIZE;
  const rows = allProjects.slice(start, start + PAGE_SIZE);
  const typeValue = typeFilter.map((type) => TYPE_LABEL[type]()).join(', ');

  return (
    <SettingsPage>
      <SettingsPageHeader
        title={t('Projects')}
        description={t('Manage your automation projects')}
        actions={
          <LockedFeatureUsage
            featureKey="PROJECTS"
            unlocked={
              isNil(platform.plan.billedTeamProjectsLimit) ||
              teamProjectsCount < platform.plan.billedTeamProjectsLimit
            }
            used={teamProjectsCount}
            limit={platform.plan.billedTeamProjectsLimit}
            label={t('team projects')}
          >
            <CreateProjectButton
              variant="full"
              projects={allProjects}
              className="h-8 rounded-lg px-3"
            />
          </LockedFeatureUsage>
        }
      />
      <SettingsToolbar>
        <SettingsSearch
          value={displayName}
          onChange={(value) => updateParam('displayName', [value])}
          placeholder={t('Search projects')}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SettingsFilterChip
              label={t('Type')}
              value={typeValue || undefined}
              onClear={() => updateParam('type', [])}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-40">
            {Object.values(ProjectType).map((type) => (
              <DropdownMenuCheckboxItem
                key={type}
                checked={typeFilter.includes(type)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  updateParam(
                    'type',
                    checked
                      ? [...typeFilter, type]
                      : typeFilter.filter((value) => value !== type)
                  )
                }
              >
                {TYPE_LABEL[type]()}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SettingsToolbar>
      <SettingsTable
        columns={columns}
        rows={rows}
        getRowId={(project) => project.id}
        onRowClick={(project) => navigate(`/platform/projects/${project.id}`)}
        empty={t('No projects found')}
        rowAction={(project) => (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={t('Actions')}
                className="inline-flex size-7 items-center justify-center rounded-md text-gray-9 group-hover/row:text-gray-12 hover:bg-gray-4"
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => navigate(`/platform/projects/${project.id}`)}
              >
                {t('Settings')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openProject(project)}>
                {t('Open project')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        footer={{
          from: total === 0 ? 0 : start + 1,
          to: start + rows.length,
          total,
          onPrevious:
            pageIndex > 0 ? () => setPageIndex(pageIndex - 1) : undefined,
          onNext:
            start + PAGE_SIZE < total
              ? () => setPageIndex(pageIndex + 1)
              : undefined,
        }}
      />
    </SettingsPage>
  );
}

const PAGE_SIZE = 25;

const TYPE_LABEL: Record<ProjectType, () => string> = {
  [ProjectType.TEAM]: () => t('Team'),
  [ProjectType.PERSONAL]: () => t('Personal'),
};
