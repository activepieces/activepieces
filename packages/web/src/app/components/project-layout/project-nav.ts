import { Permission } from '@activepieces/core-utils';
import { ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import {
  Bot,
  History,
  House,
  LayoutTemplate,
  LucideIcon,
  Package,
  PlugZap,
  ShieldCheck,
  Table2,
  Unplug,
  Workflow,
} from 'lucide-react';

import { useEmbedding } from '@/components/providers/embed-provider';
import { useAgentsNavVisible } from '@/features/agents';
import { flowApprovalsHooks } from '@/features/flow-approvals';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { canSeeHome } from '@/lib/route-utils';

import { mcpHooks } from '../project-settings/mcp-server/utils/mcp-hooks';

export function useProjectNavItems(): ProjectNavItem[] {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { platform } = platformHooks.useCurrentPlatform();
  const { checkAccess, isFetchingProjectRole } = useAuthorization();
  const { embedState } = useEmbedding();
  const agentsVisible = useAgentsNavVisible();
  const { reachesProject } = mcpHooks.useMcpReach({
    enabled: !embedState.isEmbedded,
  });
  const { data: pendingApprovals } =
    flowApprovalsHooks.usePendingApprovalsBadge();
  return buildProjectNavItems({
    project,
    checkAccess,
    roleLoaded: !isFetchingProjectRole,
    environmentsEnabled: platform.plan.environmentsEnabled,
    embed: embedState,
    agentsVisible,
    reachesMcp: reachesProject(project.id),
    pendingApprovals: pendingApprovals?.data.length,
  });
}

export function buildProjectNavItems({
  project,
  checkAccess,
  roleLoaded,
  environmentsEnabled,
  embed,
  agentsVisible,
  reachesMcp,
  pendingApprovals,
}: NavContext): ProjectNavItem[] {
  const embedded = embed.isEmbedded;
  const inProject = (path: string) => `/projects/${project.id}${path}`;
  const canReadConnections = checkAccess(Permission.READ_APP_CONNECTION);
  const canReadVariables = checkAccess(Permission.READ_VARIABLE);

  const candidates: NavCandidate[] = [
    {
      id: 'home',
      to: inProject('/home'),
      label: t('Home'),
      icon: House,
      placement: 'main',
      show: !embedded && canSeeHome(checkAccess),
    },
    {
      id: 'flows',
      to: inProject('/flows'),
      label: t('Automations'),
      icon: Workflow,
      placement: 'main',
      show: checkAccess(Permission.READ_FLOW),
    },
    {
      id: 'tables',
      to: inProject('/tables'),
      label: t('Tables'),
      icon: Table2,
      placement: 'main',
      show: checkAccess(Permission.READ_TABLE) && !embed.hideTables,
    },
    {
      id: 'agents',
      to: '/agents',
      label: t('Agents'),
      icon: Bot,
      placement: 'hidden',
      show: agentsVisible && !embedded,
    },
    {
      id: 'runs',
      to: inProject('/runs'),
      label: t('Runs'),
      icon: History,
      placement: 'main',
      show: checkAccess(Permission.READ_RUN),
    },
    {
      id: 'connections',
      to: canReadConnections
        ? inProject('/connections')
        : inProject('/connections?view=variables'),
      activeOn: inProject('/connections'),
      label: t('Connections'),
      icon: PlugZap,
      placement: 'main',
      show: canReadConnections || canReadVariables,
    },
    {
      id: 'templates',
      to: '/templates',
      label: t('Templates'),
      icon: LayoutTemplate,
      placement: 'more',
      show: !embedded,
    },
    {
      id: 'approvals',
      to: inProject('/approvals'),
      label: t('Approvals'),
      icon: ShieldCheck,
      placement: 'more',
      count: pendingApprovals,
      show:
        environmentsEnabled &&
        !!project.sensitive &&
        roleLoaded &&
        checkAccess(Permission.PUBLISH_SENSITIVE_FLOW_ACCESS),
    },
    {
      id: 'releases',
      to: inProject('/releases'),
      label: t('Releases'),
      icon: Package,
      placement: 'more',
      show:
        project.releasesEnabled &&
        checkAccess(Permission.READ_PROJECT_RELEASE) &&
        !embedded,
    },
    {
      id: 'mcp',
      to: inProject('/mcp-server'),
      label: t('AI clients'),
      icon: Unplug,
      placement: 'more',
      show: reachesMcp && !embedded,
    },
  ];
  return candidates.flatMap(({ show, ...item }) => (show ? [item] : []));
}

function formatCount(count: number): string {
  return count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : String(count);
}

const MAX_SHOWN_COUNT = 10;

export const projectNavUtils = { formatCount };

type NavCandidate = ProjectNavItem & { show: boolean };

type NavContext = {
  project: ProjectWithLimits;
  checkAccess: (permission: Permission) => boolean;
  roleLoaded: boolean;
  environmentsEnabled: boolean;
  embed: { isEmbedded: boolean; hideTables: boolean };
  agentsVisible: boolean;
  reachesMcp: boolean;
  pendingApprovals?: number;
};

export type ProjectNavItem = {
  id: ProjectNavId;
  to: string;
  activeOn?: string;
  label: string;
  icon: LucideIcon;
  placement: ProjectNavPlacement;
  count?: number;
};

export type ProjectNavPlacement = 'main' | 'more' | 'hidden';

export type ProjectNavId =
  | 'home'
  | 'flows'
  | 'tables'
  | 'agents'
  | 'runs'
  | 'connections'
  | 'templates'
  | 'approvals'
  | 'releases'
  | 'mcp';
