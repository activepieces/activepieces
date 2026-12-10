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
};

export const STATIC_PAGES: StaticPage[] = [
  {
    id: 'page-automations',
    label: 'Flows',
    href: '/flows',
    icon: WorkflowIcon,
  },
  {
    id: 'page-tables',
    label: 'Tables',
    href: '/tables',
    icon: LayoutGridIcon,
  },
  {
    id: 'page-explore',
    label: 'Templates',
    href: '/templates',
    icon: CompassIcon,
  },
  {
    id: 'page-mcp',
    label: 'MCP',
    href: '/mcp-server',
    icon: ConnectIcon,
  },
  // Admin pages
  {
    id: 'page-platform-projects',
    label: 'Admin — Projects',
    href: '/platform/projects',
    icon: LayoutGridIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-users',
    label: 'Admin — Users',
    href: '/platform/users',
    icon: UsersIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-ai',
    label: 'Admin — AI Center',
    href: '/platform/ai',
    icon: BotIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-ai-tiers',
    label: 'Admin — AI Tiers',
    href: '/platform/ai/tiers',
    icon: BotIcon,
    requiresPlatformAdmin: true,
    hiddenOnEdition: ApEdition.COMMUNITY,
  },
  {
    id: 'page-platform-ai-capabilities',
    label: 'Admin — AI Capabilities',
    href: '/platform/ai/capabilities',
    icon: BotIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-ai-usage',
    label: 'Admin — AI Usage',
    href: '/platform/ai/usage',
    icon: BotIcon,
    requiresPlatformAdmin: true,
    hiddenOnEdition: ApEdition.COMMUNITY,
  },
  {
    id: 'page-platform-mcp',
    label: 'Admin — MCP Tools',
    href: '/platform/mcp',
    icon: ConnectIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-mcp-activity',
    label: 'Admin — MCP Activity',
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
    label: 'Admin — Global Connections',
    href: '/platform/connections/global',
    icon: UnplugIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-pieces',
    label: 'Admin — Pieces',
    href: '/platform/pieces',
    icon: PuzzleIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-piece-sets',
    label: 'Admin — Piece Sets',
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
    label: 'Admin — Audit Logs',
    href: '/platform/audit-log',
    icon: SquareDashedBottomCodeIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-sso',
    label: 'Admin — Authentication',
    href: '/platform/sso',
    icon: LogInIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-project-roles',
    label: 'Admin — Roles & Access',
    href: '/platform/users/roles',
    icon: Settings2Icon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-api-keys',
    label: 'Admin — API Keys',
    href: '/platform/api-keys',
    icon: FileJson2Icon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-secret-managers',
    label: 'Admin — Secret Managers',
    href: '/platform/secret-managers',
    icon: KeyRoundIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-workers',
    label: 'Admin — Workers',
    href: '/platform/workers',
    icon: ServerIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-worker-groups',
    label: 'Admin — Worker Groups',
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
    label: 'Admin — Runs Health',
    href: '/platform/health/runs',
    icon: FileHeartIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-health-queue',
    label: 'Admin — Queue Health',
    href: '/platform/health/queue',
    icon: FileHeartIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-triggers',
    label: 'Admin — Triggers',
    href: '/platform/triggers',
    icon: MousePointerClickIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-event-streaming',
    label: 'Admin — Event Streaming',
    href: '/platform/audit-log/streaming',
    icon: WebhookIcon,
    requiresPlatformAdmin: true,
  },
  {
    id: 'page-platform-admin',
    label: 'Platform Admin',
    href: '/platform/projects',
    icon: ShieldIcon,
    requiresPlatformAdmin: true,
  },
];

function isVisible({
  page,
  isPlatformAdmin,
  edition,
}: {
  page: StaticPage;
  isPlatformAdmin: boolean;
  edition: ApEdition | null;
}): boolean {
  return (
    (!page.requiresPlatformAdmin || isPlatformAdmin) &&
    page.hiddenOnEdition !== edition
  );
}

function isVisibleInHistory({
  entry,
  isPlatformAdmin,
  edition,
}: {
  entry: { id: string; type: string };
  isPlatformAdmin: boolean;
  edition: ApEdition | null;
}): boolean {
  if (entry.type !== 'page') {
    return true;
  }
  const page = STATIC_PAGES.find((candidate) => candidate.id === entry.id);
  return page !== undefined && isVisible({ page, isPlatformAdmin, edition });
}

export const staticPageUtils = { isVisible, isVisibleInHistory };
