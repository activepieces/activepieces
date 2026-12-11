import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { ComponentType } from 'react';

import { McpSvg } from '@/assets/img/custom/mcp';
import { BoxIcon } from '@/components/icons/box';
import { ChartColumnBigIcon } from '@/components/icons/chart-column-big';
import { FileHeartIcon } from '@/components/icons/file-heart';
import { FileJson2Icon } from '@/components/icons/file-json2';
import { FrameIcon } from '@/components/icons/frame';
import { HistoryIcon } from '@/components/icons/history';
import { KeyRoundIcon } from '@/components/icons/key-round';
import { LayoutGridIcon } from '@/components/icons/layout-grid';
import { LogInIcon } from '@/components/icons/log-in';
import { PuzzleIcon } from '@/components/icons/puzzle';
import { ReceiptIcon } from '@/components/icons/receipt';
import { ServerIcon } from '@/components/icons/server';
import { SettingsIcon } from '@/components/icons/settings';
import { SparklesIcon } from '@/components/icons/sparkles';
import { UnplugIcon } from '@/components/icons/unplug';
import { UsersIcon } from '@/components/icons/users';
import { FeatureKey, PLATFORM_FEATURES } from '@/features/billing';
import { workerGroupsLock } from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl } from '@/lib/admin-control';

export function useAdminNav(): AdminNavGroup[] {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  return buildAdminNav({ plan: platform.plan, edition });
}

export function useAdminSection(id: AdminSectionId) {
  const groups = useAdminNav();
  return (
    groups
      .flatMap((group) => group.sections)
      .find((section) => section.id === id) ?? null
  );
}

function buildAdminNav({
  plan,
  edition,
}: {
  plan: AdminPlan;
  edition: ApEdition | null | undefined;
}): AdminNavGroup[] {
  const isCommunity = edition === ApEdition.COMMUNITY;
  const isCloud = edition === ApEdition.CLOUD;
  return [
    {
      label: t('Organization'),
      sections: [
        {
          id: 'general',
          to: '/settings/org/general',
          icon: SettingsIcon,
          title: t('General'),
          description: isCloud
            ? t('Your organization’s name, branding and new member defaults.')
            : t(
                'Your organization’s name, branding, new member defaults and telemetry.',
              ),
          docsPath: 'admin-guide/guides/general',
        },
        {
          id: 'billing',
          to: '/settings/org/billing',
          icon: ReceiptIcon,
          title: t('Billing'),
          description: t(
            'Your plan, seats, credits and usage. Questions? Email support@activepieces.com.',
          ),
          docsPath: 'admin-guide/guides/billing',
          locked: isCommunity,
          featureKey: 'BILLING',
        },
        {
          id: 'members',
          to: '/settings/org/people',
          icon: UsersIcon,
          title: t('Members'),
          description: t(
            'Invite people, change their role or turn off access.',
          ),
          docsPath: 'admin-guide/guides/permissions',
          tabs: [
            { to: '/settings/org/people', label: t('Members'), end: true },
            {
              to: '/settings/org/people/roles',
              label: t('Roles'),
              description: t(
                'Choose what each role can view and edit in a project.',
              ),
              locked: !plan.projectRolesEnabled,
            },
          ],
        },
        {
          id: 'projects',
          to: '/settings/org/spaces',
          icon: BoxIcon,
          title: t('Projects'),
          description: t(
            'Every project in your organization, with its members and flows.',
          ),
          docsPath: 'admin-guide/guides/structure-projects',
        },
        {
          id: 'analytics',
          to: '/settings/org/analytics',
          icon: ChartColumnBigIcon,
          title: t('Analytics'),
          description: t('How much work your flows do, across projects.'),
          locked: !plan.analyticsEnabled,
          featureKey: 'ANALYTICS',
        },
      ],
    },
    {
      label: t('Apps & AI'),
      sections: [
        {
          id: 'apps',
          to: '/settings/org/apps',
          icon: PuzzleIcon,
          title: t('Apps'),
          description: t(
            'Apps your members can use in flows. Install custom apps and set up OAuth apps.',
          ),
          docsPath: 'admin-guide/guides/manage-pieces',
          tabs: [
            { to: '/settings/org/apps', label: t('Apps'), end: true },
            {
              to: '/settings/org/apps/sets',
              label: t('App sets'),
              description: t(
                'Choose which apps each project sees, and which steps a flow needs before it can be published.',
              ),
              locked: !plan.managePiecesEnabled,
            },
          ],
        },
        {
          id: 'templates',
          to: '/settings/org/templates',
          icon: LayoutGridIcon,
          title: t('Templates'),
          description: t('Ready-made flows your members can start from.'),
          docsPath: 'admin-guide/guides/templates',
          locked: !plan.manageTemplatesEnabled,
          featureKey: PLATFORM_FEATURES.templates.featureKey,
        },
        {
          id: 'ai',
          to: '/settings/org/ai',
          icon: SparklesIcon,
          title: t('AI'),
          description: t(
            'Connect AI provider keys and choose which projects can use them.',
          ),
          docsPath: 'admin-guide/guides/setup-ai-providers',
          locked: !plan.aiProvidersEnabled,
          featureKey: PLATFORM_FEATURES.aiProviders.featureKey,
          tabs: [
            { to: '/settings/org/ai', label: t('Providers'), end: true },
            {
              to: '/settings/org/ai/tiers',
              label: t('Tiers'),
              description: t('Named model choices your builders pick from.'),
              docsPath: 'admin-guide/guides/ai-tiers',
              hidden: isCommunity,
            },
            {
              to: '/settings/org/ai/capabilities',
              label: t('Capabilities'),
              description: t(
                'Extra skills for chat, agents and knowledge bases.',
              ),
              docsPath: 'admin-guide/guides/ai-capabilities',
              hidden: isCommunity,
            },
            {
              to: '/settings/org/ai/usage',
              label: t('Usage'),
              description: t(
                'Where your AI spend goes across flows, agents and chat.',
              ),
              docsPath: 'admin-guide/guides/ai-usage',
              hidden: isCommunity,
            },
          ],
        },
        {
          id: 'connections',
          to: '/settings/org/connections',
          icon: UnplugIcon,
          title: t('Connections'),
          description: t(
            'Connections in every project. Create one here to share it with several projects.',
          ),
          docsPath: 'admin-guide/guides/global-connections',
        },
      ],
    },
    {
      label: t('Security'),
      sections: [
        {
          id: 'sign-in',
          to: '/settings/org/sign-in',
          icon: LogInIcon,
          title: t('Sign-in'),
          description: t(
            'Choose how members sign in and which email domains can join.',
          ),
          docsPath: 'admin-guide/guides/sso',
          locked: !plan.ssoEnabled,
          featureKey: PLATFORM_FEATURES.sso.featureKey,
        },
        {
          id: 'api-keys',
          to: '/settings/org/api-keys',
          icon: FileJson2Icon,
          title: t('API keys'),
          description: t('Keys that let scripts and services use the API.'),
          docsPath: 'admin-guide/guides/api-keys',
          locked: !plan.apiKeysEnabled,
          featureKey: PLATFORM_FEATURES.apiKeys.featureKey,
        },
        {
          id: 'audit-log',
          to: '/settings/org/audit-log',
          icon: HistoryIcon,
          title: t('Audit log'),
          description: t('Who did what, and when, across your organization.'),
          docsPath: 'admin-guide/security/audit-logs/overview',
          locked: !plan.auditLogEnabled && !plan.eventStreamingEnabled,
          featureKey: PLATFORM_FEATURES.auditLogs.featureKey,
          tabs: [
            {
              to: '/settings/org/audit-log',
              label: t('Events'),
              end: true,
              locked: !plan.auditLogEnabled,
            },
            {
              to: '/settings/org/audit-log/streaming',
              label: t('Streaming'),
              description: t(
                'Send every audit event to your own tools as it happens.',
              ),
              docsPath: 'admin-guide/guides/event-streaming',
              locked: !plan.eventStreamingEnabled,
            },
          ],
        },
        {
          id: 'secret-managers',
          to: '/settings/org/secret-managers',
          icon: KeyRoundIcon,
          title: t('Secret managers'),
          description: t(
            'Connect an external vault so connections can read their secrets from it.',
          ),
          docsPath: 'admin-guide/guides/secret-managers/overview',
          locked: !plan.secretManagersEnabled,
          featureKey: PLATFORM_FEATURES.secretManagers.featureKey,
        },
      ],
    },
    {
      label: t('Developers'),
      sections: [
        {
          id: 'embedding',
          to: '/settings/org/embedding',
          icon: FrameIcon,
          title: t('Embedding'),
          description: t(
            'Choose who can embed your flows and create the keys that sign each session.',
          ),
          docsPath: 'admin-guide/guides/embedding',
          docsControl: AdminControl.EMBEDDING_DOCS_LINK,
          locked: !plan.embeddingEnabled,
          featureKey: PLATFORM_FEATURES.embedding.featureKey,
        },
        {
          id: 'mcp',
          to: '/settings/org/mcp',
          icon: McpSvg,
          title: t('MCP'),
          description: t(
            'Choose the tools AI clients can use in every project and in Chat. They act with the signed-in member’s permissions.',
          ),
          docsPath: 'mcp/overview',
          tabs: [
            { to: '/settings/org/mcp', label: t('Tools'), end: true },
            {
              to: '/settings/org/mcp/activity',
              label: t('Activity'),
              description: t(
                'App actions run by AI clients like Claude and Cursor. Other tool calls are not logged.',
              ),
            },
          ],
        },
      ],
    },
    {
      label: t('Operations'),
      sections: [
        {
          id: 'health',
          to: '/settings/system/health',
          icon: FileHeartIcon,
          title: t('Health'),
          description: t(
            'Checks for your servers, workers and release version.',
          ),
          docsPath: 'admin-guide/guides/health',
          tabs: [
            { to: '/settings/system/health', label: t('System'), end: true },
            {
              to: '/settings/system/health/workers',
              label: t('Workers'),
              description: t(
                'The machines that run your flows, and how busy they are.',
              ),
              docsPath: 'admin-guide/guides/workers',
            },
            {
              to: '/settings/system/health/runs',
              label: t('Runs'),
              description: t('Jobs done, success rate and errors by month.'),
            },
            {
              to: '/settings/system/health/queue',
              label: t('Queue'),
              description: t('Jobs running now and jobs waiting for a worker.'),
            },
            {
              to: '/settings/system/health/triggers',
              label: t('Triggers'),
              description: t(
                'How each app’s triggers did over the last 14 days.',
              ),
              docsPath: 'admin-guide/guides/trigger-health',
            },
          ],
        },
        {
          id: 'worker-groups',
          to: '/settings/system/worker-groups',
          icon: ServerIcon,
          title: t('Worker groups'),
          description: t(
            'Servers set aside for specific projects or flows. Everything else runs on your shared workers.',
          ),
          docsPath: 'install/configure-operate/worker-groups',
          locked: workerGroupsLock.reason({ edition, plan }) !== null,
        },
      ],
    },
  ];
}

type AdminPlan = ReturnType<
  typeof platformHooks.useCurrentPlatform
>['platform']['plan'];

export type AdminSectionId =
  | 'general'
  | 'billing'
  | 'members'
  | 'projects'
  | 'analytics'
  | 'apps'
  | 'templates'
  | 'ai'
  | 'connections'
  | 'sign-in'
  | 'api-keys'
  | 'audit-log'
  | 'secret-managers'
  | 'embedding'
  | 'mcp'
  | 'health'
  | 'worker-groups';

export type AdminTab = {
  to: string;
  label: string;
  description?: string;
  docsPath?: string;
  end?: boolean;
  locked?: boolean;
  hidden?: boolean;
};

export type AdminSection = {
  id: AdminSectionId;
  to: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  docsPath?: string;
  docsControl?: AdminControl;
  locked?: boolean;
  featureKey?: FeatureKey;
  tabs?: AdminTab[];
};

export type AdminNavGroup = {
  label: string;
  sections: AdminSection[];
};
