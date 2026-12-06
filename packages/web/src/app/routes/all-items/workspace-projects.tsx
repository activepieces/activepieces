import { PlatformRole, ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight, Layers } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { ApProjectDisplay, CreateProjectButton } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { projectLook } from './all-items-cards';
import { ALL_PROJECTS } from './all-items-toolbar';

export function WorkspaceProjects({
  projects,
  counts,
  total,
  selected,
  onSelect,
}: {
  projects: ProjectWithLimits[];
  counts: Record<string, number>;
  total: number;
  selected: string;
  onSelect: (projectId: string) => void;
}) {
  const navigate = useNavigate();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: currentUser } = userHooks.useCurrentUser();
  const canCreate =
    platform.plan.billedTeamProjectsLimit !== 0 &&
    currentUser?.platformRole === PlatformRole.ADMIN;

  const openProject = (projectId: string) => {
    if (projectId !== authenticationSession.getProjectId()) {
      authenticationSession.switchToProject(projectId);
    }
    navigate(`/projects/${projectId}/automations`);
  };

  return (
    <section className="flex flex-col gap-3 px-12 pb-6">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-gray-12">{t('Projects')}</h2>
        <span className="text-sm text-gray-11">{projects.length}</span>
        {canCreate && (
          <CreateProjectButton
            variant="icon"
            projects={projects}
            onCreate={(project) => openProject(project.id)}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={selected === ALL_PROJECTS}
          onClick={() => onSelect(ALL_PROJECTS)}
          className={cn(CHIP, selected === ALL_PROJECTS && SELECTED, 'pr-3.5')}
        >
          <span className="flex size-6 items-center justify-center rounded-md bg-gray-3 text-gray-11">
            <Layers className="size-3.5" />
          </span>
          {t('All projects')}
          <span className="text-xs text-gray-11">{total}</span>
        </button>
        {projects.map((project) => (
          <div
            key={project.id}
            className={cn(
              CHIP,
              'group/chip p-0',
              selected === project.id && SELECTED,
            )}
          >
            <button
              type="button"
              aria-pressed={selected === project.id}
              onClick={() =>
                onSelect(selected === project.id ? ALL_PROJECTS : project.id)
              }
              className="flex h-full items-center gap-2 rounded-l-xl pl-1.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
            >
              <ApProjectDisplay
                title={projectLook.name(project)}
                icon={project.icon}
                projectType={project.type}
                framePersonalIcon
                iconClassName="size-6 text-xs font-semibold [&_svg]:size-3.5"
              />
              <span className="text-xs text-gray-11">
                {counts[project.id] ?? 0}
              </span>
            </button>
            <button
              type="button"
              aria-label={t('Open {name}', { name: projectLook.name(project) })}
              onClick={() => openProject(project.id)}
              className="flex h-full items-center rounded-r-xl px-2 text-gray-10 transition-colors hover:text-gray-12 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
            >
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

const CHIP =
  'flex h-9 items-center gap-2 rounded-xl border border-gray-6 bg-gray-1 pl-1.5 text-sm text-gray-12 transition-colors duration-150 hover:bg-gray-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50';
const SELECTED = 'border-gray-9 bg-gray-3 hover:bg-gray-3';
