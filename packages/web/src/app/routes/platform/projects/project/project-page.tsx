import { ApFlagId, ProjectType, ProjectWithLimits } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowUpRight, SearchX, User } from 'lucide-react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import {
  AdminEmpty,
  AdminPage,
  AdminPageHeader,
  adminSurface,
} from '@/app/components/admin';
import { PageTitle } from '@/app/components/page-title';
import { MembersSettings } from '@/app/components/project-settings/members';
import { useMemberRows } from '@/app/components/project-settings/members/use-member-rows';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { MembersProjectProvider } from '@/features/members';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { authenticationSession } from '@/lib/authentication-session';

import { ProjectBadge } from '../../infra/workers/worker-groups/parts';

import {
  platformProjectQueries,
  projectsListSearch,
} from './platform-project-queries';
import { ProjectOverview } from './project-overview';
import { ProjectSettings, ProjectSettingsSkeleton } from './project-settings';

export function PlatformProjectPage() {
  const { projectId = '' } = useParams();
  const { pathname } = useLocation();
  const splat = pathname
    .slice(`/platform/projects/${projectId}`.length)
    .replace(/^\/|\/$/g, '');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: showProjectMembers } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );
  const {
    data: project,
    isLoading,
    error,
    refetch,
  } = platformProjectQueries.useProject(projectId);
  const back = {
    label: t('Projects'),
    to: `/platform/projects${projectsListSearch.read()}`,
  };

  if (error) {
    return (
      <PageTitle title={t('Project')}>
        <AdminPage>
          <AdminPageHeader back={back} title={null} />
          {platformProjectQueries.isNotFound(error) ? (
            <AdminEmpty
              framed={false}
              className="flex-1"
              icon={<SearchX />}
              title={t('Project not found')}
              description={t('It was deleted, or the link is wrong.')}
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link to={back.to}>{t('Back to projects')}</Link>
                </Button>
              }
            />
          ) : (
            <DataFetchErrorState
              entity={t('project')}
              onRetry={refetch}
              className={adminSurface.card}
            />
          )}
        </AdminPage>
      </PageTitle>
    );
  }

  if (isLoading || !project) {
    return (
      <PageTitle title={t('Project')}>
        <AdminPage>
          <AdminPageHeader
            back={back}
            title={<Skeleton className="h-8 w-72 bg-gray-4" />}
            description={<Skeleton className="h-4 w-56 bg-gray-4" />}
          >
            <OpenProjectButton projectId={null} />
          </AdminPageHeader>
          <ProjectSettingsSkeleton />
        </AdminPage>
      </PageTitle>
    );
  }

  const isDefault =
    platform.plan.projectRolesEnabled &&
    platform.defaultProjectIds.includes(project.id);

  const showMembers =
    project.type === ProjectType.TEAM &&
    platform.plan.projectRolesEnabled &&
    showProjectMembers === true;
  const requestedTab = PROJECT_TABS.find((tab) => tab === splat) ?? 'overview';
  const tab =
    requestedTab === 'members' && !showMembers ? 'overview' : requestedTab;
  if (splat !== '' && (splat !== tab || tab === 'overview')) {
    return (
      <Navigate replace to={projectTabPath({ projectId: project.id, tab })} />
    );
  }
  const header = (
    <>
      <AdminPageHeader
        back={back}
        title={<ProjectTitle project={project} />}
        badge={isDefault && <Badge variant="secondary">{t('Default')}</Badge>}
        description={<ProjectDescription project={project} />}
      >
        <OpenProjectButton projectId={project.id} />
      </AdminPageHeader>
      <Tabs
        value={tab}
        onValueChange={(value) =>
          navigate(projectTabPath({ projectId: project.id, tab: value }), {
            replace: true,
          })
        }
      >
        <TabsList
          variant="outline"
          className="w-full shrink-0 justify-start border-b border-gray-6"
        >
          <TabsTrigger variant="outline" value="overview">
            {t('Overview')}
          </TabsTrigger>
          {showMembers && (
            <TabsTrigger variant="outline" value="members">
              {t('Members')}
              <MembersCount />
            </TabsTrigger>
          )}
          <TabsTrigger variant="outline" value="settings">
            {t('Settings')}
          </TabsTrigger>
        </TabsList>
      </Tabs>
    </>
  );

  return (
    <PageTitle title={project.displayName}>
      <MembersProjectProvider
        project={project}
        onChange={() =>
          queryClient.invalidateQueries({
            queryKey: platformProjectQueries.keys.one(project.id),
          })
        }
      >
        {tab === 'settings' ? (
          <ProjectSettings project={project} backTo={back.to} header={header} />
        ) : (
          <AdminPage>
            {header}
            {tab === 'members' ? (
              <MembersSettings />
            ) : (
              <ProjectOverview project={project} showMembers={showMembers} />
            )}
          </AdminPage>
        )}
      </MembersProjectProvider>
    </PageTitle>
  );
}

function projectTabPath({
  projectId,
  tab,
}: {
  projectId: string;
  tab: string;
}): string {
  const base = `/platform/projects/${projectId}`;
  return tab === 'overview' ? base : `${base}/${tab}`;
}

function ProjectTitle({ project }: { project: ProjectWithLimits }) {
  return (
    <div className="flex min-w-0 max-w-full items-center gap-2.5">
      {project.type === ProjectType.PERSONAL ? (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gray-3 text-gray-11">
          <User className="size-4" />
        </span>
      ) : (
        <ProjectBadge
          name={project.displayName}
          color={project.icon.color}
          size="lg"
        />
      )}
      <TextWithTooltip tooltipMessage={project.displayName}>
        <h1 className="min-w-0 text-2xl font-semibold tracking-tight text-gray-12">
          {project.displayName}
        </h1>
      </TextWithTooltip>
    </div>
  );
}

function ProjectDescription({ project }: { project: ProjectWithLimits }) {
  return (
    <span>
      {project.type === ProjectType.PERSONAL
        ? t('Personal project')
        : t('Team project')}
      {' · '}
      {t('Created')} <FormattedDate date={new Date(project.created)} />
    </span>
  );
}

function OpenProjectButton({ projectId }: { projectId: string | null }) {
  const navigate = useNavigate();
  const button = (
    <Button
      variant="outline"
      disabled={projectId === null}
      {...adminControl(AdminControl.PROJECTS_OPEN_RUN)}
      onClick={() => {
        if (projectId === null) return;
        projectCollectionUtils.setCurrentProject(projectId);
        navigate(
          authenticationSession.appendProjectRoutePrefix('/automations'),
        );
      }}
    >
      {t('Open project')}
      <ArrowUpRight className="size-4" />
    </Button>
  );
  if (projectId === null) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="bottom" align="end" className="max-w-56">
        {t('Leaves admin and makes this your current project.')}
      </TooltipContent>
    </Tooltip>
  );
}

function MembersCount() {
  const { rows, isLoading, isError } = useMemberRows();
  if (isLoading || isError) {
    return null;
  }
  return (
    <Badge variant="secondary" className="ml-1.5 px-1.5">
      {rows.length}
    </Badge>
  );
}

const PROJECT_TABS = ['overview', 'members', 'settings'] as const;
