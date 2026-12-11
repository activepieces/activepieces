import { Permission } from '@activepieces/core-utils';
import { ApEdition } from '@activepieces/shared';
import { type ComponentType } from 'react';

import { BotIcon } from '@/components/icons/bot';
import { ChartColumnBigIcon } from '@/components/icons/chart-column-big';
import { CompassIcon } from '@/components/icons/compass';
import { ConnectIcon } from '@/components/icons/connect';
import { FileHeartIcon } from '@/components/icons/file-heart';
import { FileJson2Icon } from '@/components/icons/file-json2';
import { FrameIcon } from '@/components/icons/frame';
import { KeyRoundIcon } from '@/components/icons/key-round';
import { LayoutGridIcon } from '@/components/icons/layout-grid';
import { LogInIcon } from '@/components/icons/log-in';
import { MousePointerClickIcon } from '@/components/icons/mouse-pointer-click';
import { PaletteIcon } from '@/components/icons/palette';
import { PuzzleIcon } from '@/components/icons/puzzle';
import { ReceiptIcon } from '@/components/icons/receipt';
import { ServerIcon } from '@/components/icons/server';
import { Settings2Icon } from '@/components/icons/settings2';
import { ShieldIcon } from '@/components/icons/shield';
import { SquareDashedBottomCodeIcon } from '@/components/icons/square-dashed-bottom-code';
import { UnplugIcon } from '@/components/icons/unplug';
import { UsersIcon } from '@/components/icons/users';
import { WebhookIcon } from '@/components/icons/webhook';
import { WorkflowIcon } from '@/components/icons/workflow';

export type StaticPage = {
  id: string;
  label: string;
  href: string;
  icon: ComponentType<{ className?: string; size?: number }>;
  requiresPlatformAdmin?: boolean;
  hiddenOnEdition?: ApEdition;
  hiddenWhenTablesHidden?: true;
  hiddenInEmbed?: true;
  requiresPermission?: Permission;
};

export const STATIC_PAGES: StaticPage[] = [
  {
    id: 'page-automations',
    label: 'Automations',
    href: '/flows',
    icon: WorkflowIcon,
    requiresPermission: Permission.READ_FLOW,
  },
  {
    id: 'page-tables',
    label: 'Tables',
    href: '/tables',
    icon: LayoutGridIcon,
    hiddenWhenTablesHidden: true,
    requiresPermission: Permission.READ_TABLE,
  },
  {
    id: 'page-explore',
    label: 'Templates',
    href: '/templates',
    icon: CompassIcon,
  },
  {
    id: 'page-mcp',
    label: 'AI clients',
    href: '/mcp-server',
    icon: ConnectIcon,
    hiddenInEmbed: true,
  },
  // Admin pages
  {
    id: 'page-platform-projects',
    label: 'Admin — Spaces',
    href: '/platform/projects',
    icon: LayoutGridIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-users',
    label: 'Admin — Members',
    href: '/platform/users',
    icon: UsersIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-ai',
    label: 'Admin — AI',
    href: '/platform/ai',
    icon: BotIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-ai-tiers',
    label: 'Admin — AI tiers',
    href: '/platform/ai/tiers',
    icon: BotIcon,
    requiresPlatformAdmin: true,
    hiddenOnEdition: ApEdition.COMMUNITY,
  },
  {
    id: 'page-platform-ai-capabilities',
    label: 'Admin — AI capabilities',
    href: '/platform/ai/capabilities',
    icon: BotIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-ai-usage',
    label: 'Admin — AI usage',
    href: '/platform/ai/usage',
    icon: BotIcon,
    requiresPlatformAdmin: true,
    hiddenOnEdition: ApEdition.COMMUNITY,
  },
  {
    id: 'page-platform-mcp',
    label: 'Admin — MCP tools',
    href: '/platform/mcp',
    icon: ConnectIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-mcp-activity',
    label: 'Admin — MCP activity',
    href: '/platform/mcp/activity',
    icon: ConnectIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-branding',
    label: 'Admin — General',
    href: '/platform/general',
    icon: PaletteIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-connections',
    label: 'Admin — Connections',
    href: '/platform/connections',
    icon: UnplugIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-pieces',
    label: 'Admin — Apps',
    href: '/platform/pieces',
    icon: PuzzleIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-piece-sets',
    label: 'Admin — App sets',
    href: '/platform/pieces/piece-sets',
    icon: PuzzleIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-templates',
    label: 'Admin — Templates',
    href: '/platform/templates',
    icon: LayoutGridIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-analytics',
    label: 'Admin — Analytics',
    href: '/platform/analytics',
    icon: ChartColumnBigIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-billing',
    label: 'Admin — Billing',
    href: '/platform/billing',
    icon: ReceiptIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-embedding',
    label: 'Admin — Embedding',
    href: '/platform/embedding',
    icon: FrameIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-audit-logs',
    label: 'Admin — Audit log',
    href: '/platform/audit-log',
    icon: SquareDashedBottomCodeIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-sso',
    label: 'Admin — Sign-in',
    href: '/platform/sso',
    icon: LogInIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-project-roles',
    label: 'Admin — Roles',
    href: '/platform/users/roles',
    icon: Settings2Icon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-api-keys',
    label: 'Admin — API keys',
    href: '/platform/api-keys',
    icon: FileJson2Icon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-secret-managers',
    label: 'Admin — Secret managers',
    href: '/platform/secret-managers',
    icon: KeyRoundIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-workers',
    label: 'Admin — Health: Workers',
    href: '/platform/health/workers',
    icon: ServerIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-worker-groups',
    label: 'Admin — Worker groups',
    href: '/platform/workers/groups',
    icon: ServerIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-health',
    label: 'Admin — Health',
    href: '/platform/health',
    icon: FileHeartIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-health-runs',
    label: 'Admin — Health: Runs',
    href: '/platform/health/runs',
    icon: FileHeartIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-health-queue',
    label: 'Admin — Health: Queue',
    href: '/platform/health/queue',
    icon: FileHeartIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-triggers',
    label: 'Admin — Health: Triggers',
    href: '/platform/health/triggers',
    icon: MousePointerClickIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-event-streaming',
    label: 'Admin — Audit log: Streaming',
    href: '/platform/audit-log/streaming',
    icon: WebhookIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-admin',
    label: 'Admin',
    href: '/platform/projects',
    icon: ShieldIcon,
    requiresPlatformAdmin: true,
  },
];

function isVisible({
  page,
  isPlatformAdmin,
  edition,
  embed,
  checkAccess,
}: {
  page: StaticPage;
  isPlatformAdmin: boolean;
  edition: ApEdition | null;
  embed: { isEmbedded: boolean; hideTables: boolean };
  checkAccess: (permission: Permission) => boolean;
}): boolean {
  return (
    (page.requiresPermission === undefined ||
      checkAccess(page.requiresPermission)) &&
    (!page.requiresPlatformAdmin || (isPlatformAdmin && !embed.isEmbedded)) &&
    page.hiddenOnEdition !== edition &&
    !(page.hiddenWhenTablesHidden && embed.hideTables) &&
    !(page.hiddenInEmbed && embed.isEmbedded)
  );
}

function isVisibleInHistory({
  entry,
  isPlatformAdmin,
  edition,
  embed,
  checkAccess,
}: {
  entry: { id: string; type: string };
  isPlatformAdmin: boolean;
  edition: ApEdition | null;
  embed: { isEmbedded: boolean; hideTables: boolean };
  checkAccess: (permission: Permission) => boolean;
}): boolean {
  if (entry.type !== 'page') {
    return true;
  }
  const page = STATIC_PAGES.find((candidate) => candidate.id === entry.id);
  return (
    page !== undefined &&
    isVisible({ page, isPlatformAdmin, edition, embed, checkAccess })
  );
}

export const staticPageUtils = { isVisible, isVisibleInHistory };
