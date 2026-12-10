import {
  PlatformRole,
  PROJECT_COLOR_PALETTE,
  ProjectType,
  ProjectWithLimits,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Check, ChevronsUpDown, Lock, Plus, Settings } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import { LockedGem } from '@/features/billing';
import {
  getProjectName,
  projectCollectionUtils,
  useCreateProject,
} from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { recordAccess } from '../global-search/access-history';

import { sidebarStyles } from './sidebar-styles';

export function ProjectSwitcher({ project }: { project: ProjectWithLimits }) {
  const { data: projects } = projectCollectionUtils.useAll();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: currentUser } = userHooks.useCurrentUser();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const collapsed = state === 'collapsed' && !isMobile;
  const name = getProjectName(project);
  const canCreateProject =
    platform.plan.billedTeamProjectsLimit !== 0 &&
    currentUser?.platformRole === PlatformRole.ADMIN;

  const go = (to: string) => {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    navigate(to);
  };

  const createProject = useCreateProject({
    projects,
    onCreate: (created) => go(`/projects/${created.id}/flows`),
  });

  const switchTo = (target: ProjectWithLimits) => {
    const targetName = getProjectName(target);
    recordAccess({
      id: `project-${target.id}`,
      type: 'project',
      label: targetName,
      href: `/projects/${target.id}/flows`,
    });
    if (target.id !== authenticationSession.getProjectId()) {
      authenticationSession.switchToProject(target.id);
    }
    go(
      samePageIn({
        pathname: location.pathname,
        search: location.search,
        projectId: target.id,
      }),
    );
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <SidebarMenuButton
              data-testid="project-switcher"
              tooltip={name}
              aria-label={collapsed ? name : undefined}
              className="font-medium data-[state=open]:bg-gray-4"
            >
              <ProjectTile project={project} />
              <span
                className={cn(
                  'min-w-0 flex-1 truncate',
                  sidebarStyles.labelFade,
                )}
              >
                {name}
              </span>
              <ChevronsUpDown
                className={cn('ml-auto text-gray-11', sidebarStyles.labelFade)}
              />
            </SidebarMenuButton>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            side={collapsed ? 'right' : 'bottom'}
            sideOffset={4}
            className="w-64 rounded-xl p-0"
          >
            <Command>
              {projects.length > SEARCH_THRESHOLD && (
                <CommandInput placeholder={t('Search projects')} />
              )}
              <CommandList className="max-h-80">
                <CommandEmpty>{t('No projects found')}</CommandEmpty>
                <CommandGroup>
                  {orderProjects(projects).map((item) => (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      keywords={[getProjectName(item)]}
                      onSelect={() => switchTo(item)}
                      className="h-8 gap-2"
                    >
                      <ProjectTile project={item} />
                      <span className="min-w-0 flex-1 truncate">
                        {getProjectName(item)}
                      </span>
                      {item.id === project.id && (
                        <Check className="size-4 shrink-0 text-gray-12" />
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
                <CommandSeparator />
                <CommandGroup>
                  {canCreateProject && (
                    <CommandItem
                      value="create-project"
                      onSelect={() => {
                        setOpen(false);
                        createProject.open();
                      }}
                      className="h-8 gap-2"
                    >
                      {createProject.locked ? (
                        <LockedGem />
                      ) : (
                        <Plus className="size-4" />
                      )}
                      {t('Create project')}
                    </CommandItem>
                  )}
                  <CommandItem
                    value="project-settings"
                    onSelect={() => go(`/projects/${project.id}/settings`)}
                    className="h-8 gap-2"
                  >
                    <Settings className="size-4" />
                    {t('Project settings')}
                  </CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {createProject.dialog}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function ProjectTile({ project }: { project: ProjectWithLimits }) {
  const isTeam = project.type === ProjectType.TEAM;
  const palette =
    isTeam && project.icon ? PROJECT_COLOR_PALETTE[project.icon.color] : null;
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center rounded-sm text-xs font-semibold leading-none"
      style={
        palette
          ? { backgroundColor: palette.color, color: palette.textColor }
          : undefined
      }
    >
      {isTeam ? (
        getProjectName(project).charAt(0).toUpperCase()
      ) : (
        <Lock className="size-3! text-gray-11" />
      )}
    </span>
  );
}

function samePageIn({
  pathname,
  search,
  projectId,
}: {
  pathname: string;
  search: string;
  projectId: string;
}): string {
  if (CROSS_PROJECT_PAGES.some((page) => pathname.startsWith(page))) {
    return `${pathname}${search}`;
  }
  const section = pathname.match(/^\/projects\/[^/]+\/([^/]+)/)?.[1];
  const listPage = PROJECT_LIST_PAGES.find((page) => page === section);
  return `/projects/${projectId}/${listPage ?? 'flows'}`;
}

function orderProjects(projects: ProjectWithLimits[]): ProjectWithLimits[] {
  const byName = (a: ProjectWithLimits, b: ProjectWithLimits) =>
    getProjectName(a).localeCompare(getProjectName(b));
  const personal = projects.filter((item) => item.type !== ProjectType.TEAM);
  const team = projects.filter((item) => item.type === ProjectType.TEAM);
  return [...personal.sort(byName), ...team.sort(byName)];
}

const SEARCH_THRESHOLD = 10;

const CROSS_PROJECT_PAGES = ['/agents', '/mcp-server'];

const PROJECT_LIST_PAGES = [
  'flows',
  'tables',
  'runs',
  'connections',
  'approvals',
  'releases',
  'settings',
];
