import { Permission } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  PlatformRole,
  PROJECT_COLOR_PALETTE,
  ProjectType,
  ProjectWithLimits,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Check, ChevronsUpDown, Lock, Plus, Settings } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { mcpHooks } from '@/app/components/project-settings/mcp-server/utils/mcp-hooks';
import { useEmbedding } from '@/components/providers/embed-provider';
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
import { useAgentsAvailable } from '@/features/agents';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import {
  getProjectName,
  projectCollectionUtils,
  useCreateProject,
} from '@/features/projects';
import { projectRoleQuery } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { recordAccess } from '../global-search/access-history';
import {
  buildProjectNavItems,
  ProjectNavId,
} from '../project-layout/project-nav';

import { sidebarStyles } from './sidebar-styles';

export function ProjectSwitcher({ project }: { project: ProjectWithLimits }) {
  const { data: projects } = projectCollectionUtils.useAll();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: currentUser } = userHooks.useCurrentUser();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const collapsed = state === 'collapsed' && !isMobile;
  const describe = useDescribeProject();
  const landingFor = useLandingFor();
  const name = describe(project).label;
  const canCreateProject =
    platform.plan.billedTeamProjectsLimit !== 0 &&
    currentUser?.platformRole === PlatformRole.ADMIN;
  const { mine, others } = groupProjects({ projects, describe });

  const go = (to: string) => {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    navigate(to);
  };

  const createProject = useCreateProject({
    projects,
    onCreate: (created) => go(`/projects/${created.id}/flows`),
  });

  const switchTo = async (target: ProjectWithLimits) => {
    setOpen(false);
    recordAccess({
      id: `project-${target.id}`,
      type: 'project',
      label: describe(target).label,
      href: `/projects/${target.id}/flows`,
    });
    const to = await landingFor(target);
    if (target.id !== authenticationSession.getProjectId()) {
      authenticationSession.switchToProject(target.id);
    }
    go(to);
  };

  const renderItem = (item: ProjectWithLimits) => {
    const { label, keywords } = describe(item);
    return (
      <CommandItem
        key={item.id}
        value={item.id}
        keywords={keywords}
        onSelect={() => switchTo(item)}
        className="h-8 gap-2"
      >
        <ProjectTile project={item} />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {item.id === project.id && (
          <Check className="size-4 shrink-0 text-gray-12" />
        )}
      </CommandItem>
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
            <Command filter={matchKeywords}>
              {projects.length > SEARCH_THRESHOLD && (
                <CommandInput placeholder={t('Search projects')} />
              )}
              <CommandList className="max-h-80">
                <CommandEmpty>{t('No projects found')}</CommandEmpty>
                <CommandGroup>{mine.map(renderItem)}</CommandGroup>
                {others.length > 0 && (
                  <CommandGroup heading={t("Members' personal projects")}>
                    {others.map(renderItem)}
                  </CommandGroup>
                )}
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
                        <Lock className="size-4" />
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

function useDescribeProject() {
  const { data: currentUser } = userHooks.useCurrentUser();
  const { data: users } = platformUserHooks.useUsers();
  const owners = useMemo(
    () => new Map((users?.data ?? []).map((user) => [user.id, user])),
    [users],
  );
  return (project: ProjectWithLimits): ProjectDescription => {
    if (project.type === ProjectType.TEAM) {
      return { label: project.displayName, keywords: [project.displayName] };
    }
    if (project.ownerId === currentUser?.id) {
      const label = t('Your personal project');
      return { label, keywords: [label], mine: true };
    }
    const owner = owners.get(project.ownerId);
    const ownerName = owner ? personName(owner) : null;
    const label = ownerName
      ? t('Personal project · {name}', { name: ownerName })
      : getProjectName(project);
    return { label, keywords: [label, owner?.email ?? ''] };
  };
}

function useLandingFor() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { embedState } = useEmbedding();
  const agentsAvailable = useAgentsAvailable();
  const { reachesProject } = mcpHooks.useMcpReach();

  return async (target: ProjectWithLimits): Promise<string> => {
    const { pathname, search } = location;
    const match = pathname.match(/^\/projects\/[^/]+\/([^/]+)(\/[^/]+)?/);
    if (!pathname.startsWith('/projects/') || !match) {
      return `${pathname}${search}`;
    }
    const [, section, rest] = match;
    if (section === 'settings') {
      return `/projects/${target.id}/settings${rest ?? ''}`;
    }
    const role =
      edition === ApEdition.COMMUNITY
        ? null
        : await queryClient
            .fetchQuery({ ...projectRoleQuery(target.id), retry: false })
            .catch(() => null);
    const can = (permission: Permission) =>
      role?.permissions?.includes(permission) ?? true;
    const items = buildProjectNavItems({
      project: target,
      checkAccess: can,
      roleLoaded: true,
      environmentsEnabled: platform.plan.environmentsEnabled,
      embed: embedState,
      agentsVisible: agentsAvailable && can(Permission.READ_AGENT),
      reachesMcp: reachesProject(target.id),
    });
    const wanted = SECTION_NAV_IDS[section];
    const landing =
      items.find((item) => item.id === wanted) ??
      items.find((item) => FALLBACK_NAV_IDS.includes(item.id));
    return landing?.to ?? `/projects/${target.id}/settings`;
  };
}

function groupProjects({
  projects,
  describe,
}: {
  projects: ProjectWithLimits[];
  describe: (project: ProjectWithLimits) => ProjectDescription;
}) {
  const byLabel = (a: ProjectWithLimits, b: ProjectWithLimits) =>
    describe(a).label.localeCompare(describe(b).label);
  const own = projects.filter((item) => describe(item).mine);
  const team = projects.filter((item) => item.type === ProjectType.TEAM);
  const others = projects.filter(
    (item) => item.type !== ProjectType.TEAM && !describe(item).mine,
  );
  return {
    mine: [...own, ...team.sort(byLabel)],
    others: others.sort(byLabel),
  };
}

function matchKeywords(
  _value: string,
  search: string,
  keywords?: string[],
): number {
  const query = search.trim().toLowerCase();
  if (query === '') {
    return 1;
  }
  return (keywords ?? []).some((word) => word.toLowerCase().includes(query))
    ? 1
    : 0;
}

function personName(user: UserWithMetaInformation): string {
  return `${user.firstName} ${user.lastName}`.trim() || user.email;
}

const SEARCH_THRESHOLD = 10;

const SECTION_NAV_IDS: Record<string, ProjectNavId> = {
  home: 'home',
  flows: 'flows',
  automations: 'flows',
  tables: 'tables',
  agents: 'agents',
  runs: 'runs',
  connections: 'connections',
  variables: 'connections',
  approvals: 'approvals',
  releases: 'releases',
  'mcp-server': 'mcp',
};

const FALLBACK_NAV_IDS: ProjectNavId[] = ['home', 'flows', 'tables', 'runs'];

type ProjectDescription = {
  label: string;
  keywords: string[];
  mine?: boolean;
};
