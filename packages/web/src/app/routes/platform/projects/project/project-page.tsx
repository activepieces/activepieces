import { ProjectType, ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight, SearchX } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import {
  AdminEmpty,
  AdminPage,
  AdminPageHeader,
  adminSurface,
} from '@/app/components/admin';
import { PageTitle } from '@/app/components/page-title';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { ProjectBadge } from '../../infra/workers/worker-groups/parts';

import { platformProjectQueries } from './platform-project-queries';
import { ProjectSettings, ProjectSettingsSkeleton } from './project-settings';

export function PlatformProjectPage() {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const location = useLocation();
  const { platform } = platformHooks.useCurrentPlatform();
  const {
    data: project,
    isLoading,
    error,
    refetch,
  } = platformProjectQueries.useProject(projectId);
  const projectsSearch = readProjectsSearch(location.state);
  const back = {
    label: t('Projects'),
    to: `/platform/projects${projectsSearch}`,
  };

  if (error && platformProjectQueries.isNotFound(error)) {
    return (
      <PageTitle title={t('Project not found')}>
        <AdminPage>
          <AdminPageHeader back={back} title={null} />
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
        </AdminPage>
      </PageTitle>
    );
  }

  if (error) {
    return (
      <PageTitle title={t('Project')}>
        <AdminPage>
          <AdminPageHeader back={back} title={null} />
          <DataFetchErrorState
            entity={t('project')}
            onRetry={refetch}
            className={adminSurface.card}
          />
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
            title={<Skeleton className="h-8 w-72" />}
            description={<Skeleton className="h-4 w-56" />}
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

  return (
    <PageTitle title={project.displayName}>
      <ProjectSettings
        project={project}
        header={
          <AdminPageHeader
            back={back}
            title={<ProjectTitle project={project} />}
            badge={
              isDefault && <Badge variant="secondary">{t('Default')}</Badge>
            }
            description={<ProjectDescription project={project} />}
          >
            <OpenProjectButton projectId={project.id} />
          </AdminPageHeader>
        }
      />
    </PageTitle>
  );
}

function ProjectTitle({ project }: { project: ProjectWithLimits }) {
  return (
    <div className="flex min-w-0 max-w-full items-center gap-2.5">
      <ProjectBadge
        name={project.displayName}
        color={project.icon.color}
        size="lg"
      />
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
      onClick={async () => {
        if (projectId === null) return;
        await projectCollectionUtils.setCurrentProject(projectId);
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
      <TooltipContent side="bottom" className="max-w-56">
        {t('Leaves admin and makes this your current project.')}
      </TooltipContent>
    </Tooltip>
  );
}

function readProjectsSearch(state: unknown): string {
  if (
    typeof state === 'object' &&
    state !== null &&
    'projectsSearch' in state &&
    typeof state.projectsSearch === 'string'
  ) {
    return state.projectsSearch;
  }
  return '';
}
