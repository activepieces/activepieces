import { isNil, Permission } from '@activepieces/core-utils';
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
import { Check, ChevronDown, Lock, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { mcpHooks } from '@/app/components/project-settings/mcp-server/utils/mcp-hooks';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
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

export function ScopePicker() {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  const { data: projects } = projectCollectionUtils.useAll();
  if (isNil(project) || projects.length < 2) {
    return null;
  }
  return <ScopePickerMenu project={project} projects={projects} />;
}

export function PhoneScope({ onSwitch }: { onSwitch: () => void }) {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  const { data: projects } = projectCollectionUtils.useAll();
  const describe = useDescribeProject();
  if (isNil(project)) {
    return null;
  }
  if (projects.length < 2) {
    return (
      <div className="flex h-8 min-w-0 items-center gap-2 px-2 text-sm font-medium text-gray-11">
        <ProjectTile project={project} />
        <span className="min-w-0 truncate">{describe(project).label}</span>
      </div>
    );
  }
  return (
    <ScopePickerMenu
      project={project}
      projects={projects}
      onSwitch={onSwitch}
      fullWidth
    />
  );
}

function ScopePickerMenu({
  project,
  projects,
  onSwitch,
  fullWidth = false,
}: {
  project: ProjectWithLimits;
  projects: ProjectWithLimits[];
  onSwitch?: () => void;
  fullWidth?: boolean;
}) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: currentUser } = userHooks.useCurrentUser();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const describe = useDescribeProject();
  const landingFor = useLandingFor();
  const name = describe(project).label;
  const canCreateSpace =
    platform.plan.billedTeamProjectsLimit !== 0 &&
    currentUser?.platformRole === PlatformRole.ADMIN;
  const { mine, spaces, others } = groupProjects({ projects, describe });

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
    onSwitch?.();
  };

  const createSpace = useCreateProject({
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
    <div
      className={cn(
        'flex items-center gap-1',
        fullWidth ? 'w-full min-w-0' : 'shrink-0',
      )}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            data-testid="project-switcher"
            aria-label={fullWidth ? t('Switch space') : undefined}
            className={cn(
              'gap-1.5 px-2 font-medium text-gray-11 data-[state=open]:bg-gray-4',
              fullWidth ? 'w-full justify-start' : 'max-w-56',
            )}
          >
            <ProjectTile project={project} />
            <span className="min-w-0 flex-1 truncate text-left">{name}</span>
            <ChevronDown className="size-3.5 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-64 rounded-xl p-0"
        >
          <Command filter={matchKeywords}>
            {projects.length > SEARCH_THRESHOLD && (
              <CommandInput placeholder={t('Search spaces')} />
            )}
            <CommandList className="max-h-80">
              <CommandEmpty>{t('No spaces found')}</CommandEmpty>
              <CommandGroup>{mine.map(renderItem)}</CommandGroup>
              {spaces.length > 0 && (
                <CommandGroup heading={t('Spaces')}>
                  {spaces.map(renderItem)}
                </CommandGroup>
              )}
              {others.length > 0 && (
                <CommandGroup heading={t("Members' work")}>
                  {others.map(renderItem)}
                </CommandGroup>
              )}
              {canCreateSpace && (
                <>
                  <CommandSeparator />
                  <CommandGroup>
                    <CommandItem
                      value="create-space"
                      onSelect={() => {
                        setOpen(false);
                        createSpace.open();
                      }}
                      className="h-8 gap-2"
                    >
                      {createSpace.locked ? (
                        <Lock className="size-4" />
                      ) : (
                        <Plus className="size-4" />
                      )}
                      {t('Create space')}
                    </CommandItem>
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {createSpace.dialog}
      {!fullWidth && (
        <span className="text-sm text-gray-9" aria-hidden>
          /
        </span>
      )}
    </div>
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
      const label = t('Your work');
      return { label, keywords: [label], mine: true };
    }
    const owner = owners.get(project.ownerId);
    const ownerName = owner ? personName(owner) : null;
    const label = ownerName ?? getProjectName(project);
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
    mine: own,
    spaces: team.sort(byLabel),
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
