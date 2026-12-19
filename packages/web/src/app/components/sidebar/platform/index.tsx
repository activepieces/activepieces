import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { UserRound } from 'lucide-react';
import { matchPath, useLocation } from 'react-router-dom';

import { McpSvg } from '@/assets/img/custom/mcp';
import { ChartColumnBigIcon } from '@/components/icons/chart-column-big';
import { FileHeartIcon } from '@/components/icons/file-heart';
import { FileJson2Icon } from '@/components/icons/file-json2';
import { FrameIcon } from '@/components/icons/frame';
import { GaugeIcon } from '@/components/icons/gauge';
import { KeyRoundIcon } from '@/components/icons/key-round';
import { LayoutGridIcon } from '@/components/icons/layout-grid';
import { LogInIcon } from '@/components/icons/log-in';
import { MousePointerClickIcon } from '@/components/icons/mouse-pointer-click';
import { PuzzleIcon } from '@/components/icons/puzzle';
import { ReceiptIcon } from '@/components/icons/receipt';
import { ServerIcon } from '@/components/icons/server';
import { SettingsIcon } from '@/components/icons/settings';
import { Settings2Icon } from '@/components/icons/settings2';
import { SparklesIcon } from '@/components/icons/sparkles';
import { SquareDashedBottomCodeIcon } from '@/components/icons/square-dashed-bottom-code';
import { UnplugIcon } from '@/components/icons/unplug';
import { UsersIcon } from '@/components/icons/users';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar-shadcn';
import { PLATFORM_FEATURES } from '@/features/billing';
import { workerGroupsLock } from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { ApSidebarItem, SidebarItemType } from '../ap-sidebar-item';

export function usePlatformNavGroups(): PlatformNavGroup[] {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);

  return [
    {
      label: t('Account'),
      items: [
        {
          to: '/account-settings',
          label: t('Profile'),
          icon: UserRound,
        },
      ],
    },
    {
      label: t('Platform'),
      items: [
        { to: '/platform/general', label: t('General'), icon: SettingsIcon },
        {
          to: '/platform/analytics',
          label: t('Impact'),
          icon: ChartColumnBigIcon,
        },
        {
          to: '/platform/projects',
          label: t('Projects'),
          icon: LayoutGridIcon,
        },
        {
          to: '/platform/users',
          label: t('Members'),
          icon: UsersIcon,
          subItems: [
            { to: '/platform/users', label: t('All members'), end: true },
            {
              to: '/platform/users/roles',
              label: t('Roles'),
              locked: !platform.plan.projectRolesEnabled,
              featureKey: PLATFORM_FEATURES.projectRoles.featureKey,
            },
          ],
        },
        {
          to: '/platform/templates',
          label: t('Templates'),
          icon: LayoutGridIcon,
          locked: !platform.plan.manageTemplatesEnabled,
          featureKey: PLATFORM_FEATURES.templates.featureKey,
        },
      ],
    },
    {
      label: t('Integrations'),
      items: [
        {
          to: '/platform/pieces',
          label: t('Pieces'),
          icon: PuzzleIcon,
          subItems: [
            { to: '/platform/pieces', label: t('All pieces'), end: true },
            {
              to: '/platform/pieces/piece-sets',
              label: t('Piece sets'),
              locked: !platform.plan.managePiecesEnabled,
              featureKey: PLATFORM_FEATURES.pieces.featureKey,
            },
          ],
        },
        {
          to: '/platform/connections',
          label: t('Connections'),
          icon: UnplugIcon,
          subItems: [
            {
              to: '/platform/connections',
              label: t('All connections'),
              end: true,
            },
            {
              to: '/platform/connections/global',
              label: t('Global connections'),
              locked: !platform.plan.globalConnectionsEnabled,
              featureKey: PLATFORM_FEATURES.globalConnections.featureKey,
            },
          ],
        },
      ],
    },
    {
      label: t('AI'),
      items: [
        {
          to: '/platform/ai',
          label: t('Providers'),
          icon: SparklesIcon,
          locked: !platform.plan.aiProvidersEnabled,
          featureKey: PLATFORM_FEATURES.aiProviders.featureKey,
          end: true,
        },
        ...(edition === ApEdition.COMMUNITY
          ? []
          : [
              {
                to: '/platform/ai/tiers',
                label: t('Tiers'),
                icon: Settings2Icon,
              },
              {
                to: '/platform/ai/capabilities',
                label: t('Capabilities'),
                icon: Settings2Icon,
              },
              {
                to: '/platform/ai/usage',
                label: t('AI spend'),
                icon: GaugeIcon,
              },
            ]),
      ],
    },
    {
      label: t('Security'),
      items: [
        {
          to: '/platform/sso',
          label: t('Authentication'),
          icon: LogInIcon,
          locked: !platform.plan.ssoEnabled,
          featureKey: PLATFORM_FEATURES.sso.featureKey,
        },
        {
          to: '/platform/secret-managers',
          label: t('Secret managers'),
          icon: KeyRoundIcon,
          locked: !platform.plan.secretManagersEnabled,
          featureKey: PLATFORM_FEATURES.secretManagers.featureKey,
        },
        {
          to: '/platform/audit-log',
          label: t('Audit log'),
          icon: SquareDashedBottomCodeIcon,
          subItems: [
            {
              to: '/platform/audit-log',
              label: t('Events'),
              end: true,
              locked: !platform.plan.auditLogEnabled,
              featureKey: PLATFORM_FEATURES.auditLogs.featureKey,
            },
            {
              to: '/platform/audit-log/streaming',
              label: t('Streaming'),
              locked: !platform.plan.eventStreamingEnabled,
              featureKey: PLATFORM_FEATURES.eventStreaming.featureKey,
            },
          ],
        },
      ],
    },
    {
      label: t('Developers'),
      items: [
        {
          to: '/platform/api-keys',
          label: t('API keys'),
          icon: FileJson2Icon,
          locked: !platform.plan.apiKeysEnabled,
          featureKey: PLATFORM_FEATURES.apiKeys.featureKey,
        },
        {
          to: '/platform/embedding',
          label: t('Embedding'),
          icon: FrameIcon,
          locked: !platform.plan.embeddingEnabled,
          featureKey: PLATFORM_FEATURES.embedding.featureKey,
        },
        {
          to: '/platform/mcp',
          label: t('MCP server'),
          icon: McpSvg,
          subItems: [
            { to: '/platform/mcp', label: t('Tools'), end: true },
            { to: '/platform/mcp/activity', label: t('Activity') },
          ],
        },
      ],
    },
    {
      label: t('Operations'),
      items: [
        {
          to: '/platform/workers',
          label: t('Workers'),
          icon: ServerIcon,
          subItems: [
            { to: '/platform/workers', label: t('Machines'), end: true },
            {
              to: '/platform/workers/groups',
              label: t('Groups'),
              locked:
                workerGroupsLock.reason({ edition, plan: platform.plan }) !==
                null,
            },
          ],
        },
        {
          to: '/platform/health',
          label: t('Health'),
          icon: FileHeartIcon,
          subItems: [
            { to: '/platform/health', label: t('System'), end: true },
            { to: '/platform/health/runs', label: t('Runs') },
            { to: '/platform/health/queue', label: t('Queue') },
          ],
        },
        {
          to: '/platform/triggers',
          label: t('Triggers'),
          icon: MousePointerClickIcon,
        },
        ...(edition === ApEdition.CLOUD
          ? []
          : [
              {
                to: '/platform/configurations',
                label: t('Configurations'),
                icon: Settings2Icon,
              },
            ]),
      ],
    },
    {
      label: t('Billing'),
      items: [
        {
          to: '/platform/billing',
          label: t('Plan'),
          icon: ReceiptIcon,
          locked: edition === ApEdition.COMMUNITY,
        },
        {
          to: '/platform/usage',
          label: t('Credit usage'),
          icon: GaugeIcon,
          locked: edition === ApEdition.COMMUNITY,
        },
      ],
    },
  ];
}

export function usePlatformNavTrail(): string[] {
  const { pathname } = useLocation();
  const groups = usePlatformNavGroups();
  let best: { trail: string[]; length: number } | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      const candidates = [
        { to: item.to, trail: [item.label] },
        ...(item.subItems ?? []).map((sub) => ({
          to: sub.to,
          trail: [item.label, sub.label],
        })),
      ];
      for (const candidate of candidates) {
        const matches =
          matchPath({ path: candidate.to, end: true }, pathname) !== null ||
          (item.end !== true &&
            matchPath({ path: candidate.to, end: false }, pathname) !== null);
        const length = candidate.to.length + candidate.trail.length;
        if (matches && (best === null || length > best.length)) {
          best = { trail: candidate.trail, length };
        }
      }
    }
  }
  return best?.trail ?? [];
}

export function PlatformNav() {
  const groups = usePlatformNavGroups();

  return (
    <div data-settings-nav="" className="flex flex-col">
      {groups.map((group) => (
        <SidebarGroup key={group.label}>
          <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => (
                <ApSidebarItem
                  type="link"
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  icon={item.icon}
                  locked={item.locked}
                  featureKey={item.featureKey}
                  subItems={item.subItems}
                  end={item.end}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </div>
  );
}

type PlatformNavItem = Pick<
  SidebarItemType,
  'to' | 'label' | 'icon' | 'locked' | 'featureKey' | 'subItems'
> & { end?: boolean };

type PlatformNavGroup = { label: string; items: PlatformNavItem[] };
