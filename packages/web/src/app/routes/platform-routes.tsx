import { t } from 'i18next';
import React, { Suspense, useMemo } from 'react';
import { matchRoutes, Navigate, useLocation } from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { Error, Success } from '@/features/billing';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

import { PlatformAdminGuard } from '../guards/platform-admin-guard';

import { LegacyPathRedirect } from './platform/legacy-path-redirect';
import { LegacyTabRedirect } from './platform/legacy-tab-redirect';
import {
  PlanFeatureGuard,
  PlanFeatureSample,
} from './platform/plan-feature-sample';
import { useAdminControlClicks } from './platform/use-admin-control-clicks';
import { useAdminPageViewed } from './platform/use-admin-page-viewed';

const AnalyticsPage = lazyWithRetry(() => import('./impact'), 'analytics');
const SettingsBilling = React.lazy(() =>
  import('./platform/billing').then((m) => ({ default: m.BillingPlanTab })),
);
const SettingsUsage = React.lazy(() =>
  import('./platform/billing').then((m) => ({ default: m.BillingUsageTab })),
);
const EventDestinationsPage = React.lazy(
  () => import('./platform/infra/event-destinations'),
);
const EventDestinationFormPage = React.lazy(
  () => import('./platform/infra/event-destinations/destination-form'),
);
const SettingsHealthPage = React.lazy(() => import('./platform/infra/health'));
const PlatformConfigurationsPage = React.lazy(() =>
  import('./platform/infra/configurations').then((m) => ({
    default: m.ConfigurationsPage,
  })),
);
const TriggerHealthPage = React.lazy(() => import('./platform/infra/triggers'));
const SettingsWorkersPage = React.lazy(
  () => import('./platform/infra/workers'),
);
const ProjectsPage = React.lazy(() => import('./platform/projects'));
const ApiKeysPage = React.lazy(() =>
  import('./platform/security/api-keys').then((m) => ({
    default: m.ApiKeysPage,
  })),
);
const AuditLogsPage = React.lazy(
  () => import('./platform/security/audit-logs'),
);
const ProjectRolePage = React.lazy(() =>
  import('./platform/security/project-role').then((m) => ({
    default: m.ProjectRolePage,
  })),
);
const AgentShieldPolicyPage = React.lazy(
  () => import('./platform/security/agent-shield'),
);
const AgentShieldTestPage = React.lazy(
  () => import('./platform/security/agent-shield/test'),
);
const AgentShieldEventsPage = React.lazy(
  () => import('./platform/security/agent-shield/events'),
);
const SecretManagersPage = React.lazy(
  () => import('./platform/security/secret-managers'),
);
const EmbedPage = React.lazy(() =>
  import('./platform/security/embed').then((m) => ({
    default: m.EmbedPage,
  })),
);
const SSOPage = React.lazy(() =>
  import('./platform/security/sso').then((m) => ({ default: m.SSOPage })),
);
const SamlSetupPage = React.lazy(() =>
  import('./platform/security/sso/saml-setup-page').then((m) => ({
    default: m.SamlSetupPage,
  })),
);
const AIProvidersPage = React.lazy(() => import('./platform/setup/ai'));
const PlatformMcpPage = React.lazy(() => import('./platform/setup/mcp'));
const GeneralPage = React.lazy(() =>
  import('./platform/setup/general').then((m) => ({
    default: m.GeneralPage,
  })),
);
const PiecesListPage = React.lazy(() =>
  import('./platform/setup/pieces').then((m) => ({
    default: m.PiecesListTab,
  })),
);
const PiecePage = React.lazy(() =>
  import('./platform/setup/pieces/piece-page').then((m) => ({
    default: m.PiecePage,
  })),
);
const PieceSetsPage = React.lazy(() =>
  import('./platform/setup/pieces/piece-sets/piece-sets-tab').then((m) => ({
    default: m.PieceSetsTab,
  })),
);
const PieceSetDetailsPage = React.lazy(() =>
  import('./platform/setup/pieces/piece-sets/piece-set-details-page').then(
    (m) => ({ default: m.PieceSetDetailsPage }),
  ),
);
const PieceSelectorPage = React.lazy(() =>
  import('./platform/setup/pieces/selector').then((m) => ({
    default: m.PieceSelectorPage,
  })),
);
const PlatformTemplatesPage = React.lazy(() =>
  import('./platform/setup/templates').then((m) => ({
    default: m.PlatformTemplatesPage,
  })),
);
const UsersPage = React.lazy(() => import('./platform/users'));
const PlatformConnectionsPage = React.lazy(
  () => import('./platform/connections'),
);

const HEALTH_TAB_PATHS = { system: '', runs: 'runs', queue: 'queue' };
const WORKERS_TAB_PATHS = { health: '', 'worker-groups': 'groups' };
const AI_TAB_PATHS = {
  providers: '',
  capabilities: 'capabilities',
  tiers: 'tiers',
  usage: 'usage',
};
const PIECES_TAB_PATHS = { pieces: '', 'piece-sets': 'piece-sets' };
const PLATFORM_CRUMBS: [string, () => string][] = [
  ['/platform/projects', () => t('Projects')],
  ['/platform/users', () => t('Users')],
  ['/platform/connections', () => t('Connections')],
  ['/platform/analytics', () => t('Analytics')],
  ['/platform/pieces', () => t('Pieces')],
  ['/platform/templates', () => t('Templates')],
  ['/platform/ai', () => t('AI Center')],
  ['/platform/sso', () => t('Authentication')],
  ['/platform/secret-managers', () => t('Secret Managers')],
  ['/platform/audit-log/streaming', () => t('Event Streaming')],
  ['/platform/audit-log', () => t('Audit Logs')],
  ['/platform/api-keys', () => t('API Keys')],
  ['/platform/embedding', () => t('Embedding')],
  ['/platform/mcp', () => t('MCP Server')],
  ['/platform/workers', () => t('Workers')],
  ['/platform/health', () => t('Health')],
  ['/platform/triggers', () => t('Triggers')],
  ['/platform/general', () => t('General')],
  ['/platform/billing', () => t('Billing & subscription')],
  ['/platform/usage', () => t('Usage')],
  ['/platform/configurations', () => t('Configurations')],
];

export const platformRoutes = [
  {
    path: '/platform',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Platform">
          <Navigate to="/platform/projects" />
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/projects',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Projects">
          <SuspenseWrapper>
            <ProjectsPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/users',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Members">
          <SuspenseWrapper>
            <UsersPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/connections',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Connections">
          <SuspenseWrapper>
            <PlatformConnectionsPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/ai',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="AI Center">
          <LegacyTabRedirect basePath="/platform/ai" tabPaths={AI_TAB_PATHS}>
            <SuspenseWrapper>
              <AIProvidersPage section="providers" />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/ai/capabilities',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="AI Capabilities">
          <LegacyTabRedirect basePath="/platform/ai" tabPaths={AI_TAB_PATHS}>
            <PlanFeatureSample feature="aiProviders">
              <SuspenseWrapper>
                <AIProvidersPage section="capabilities" />
              </SuspenseWrapper>
            </PlanFeatureSample>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/ai/tiers',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="AI Tiers">
          <LegacyTabRedirect basePath="/platform/ai" tabPaths={AI_TAB_PATHS}>
            <PlanFeatureSample feature="aiProviders">
              <SuspenseWrapper>
                <AIProvidersPage section="tiers" />
              </SuspenseWrapper>
            </PlanFeatureSample>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/ai/usage',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="AI Usage">
          <LegacyTabRedirect basePath="/platform/ai" tabPaths={AI_TAB_PATHS}>
            <PlanFeatureSample feature="aiProviders">
              <SuspenseWrapper>
                <AIProvidersPage section="usage" />
              </SuspenseWrapper>
            </PlanFeatureSample>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/ai/usage/:dimension',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="AI Usage">
          <LegacyTabRedirect basePath="/platform/ai" tabPaths={AI_TAB_PATHS}>
            <PlanFeatureSample feature="aiProviders">
              <SuspenseWrapper>
                <AIProvidersPage section="usage-list" />
              </SuspenseWrapper>
            </PlanFeatureSample>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/ai/usage/:dimension/:id',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="AI Usage">
          <LegacyTabRedirect basePath="/platform/ai" tabPaths={AI_TAB_PATHS}>
            <PlanFeatureSample feature="aiProviders">
              <SuspenseWrapper>
                <AIProvidersPage section="usage-detail" />
              </SuspenseWrapper>
            </PlanFeatureSample>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/mcp',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="MCP Tools">
          <SuspenseWrapper>
            <PlatformMcpPage section="access" />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/mcp/tools',
    element: <Navigate to="/platform/mcp" replace />,
  },
  {
    path: '/platform/mcp/activity',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="MCP Activity">
          <SuspenseWrapper>
            <PlatformMcpPage section="activity" />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/pieces',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Pieces">
          <LegacyTabRedirect
            basePath="/platform/pieces"
            tabPaths={PIECES_TAB_PATHS}
          >
            <SuspenseWrapper>
              <PiecesListPage />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/pieces/piece-sets',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Piece Sets">
          <LegacyTabRedirect
            basePath="/platform/pieces"
            tabPaths={PIECES_TAB_PATHS}
          >
            <PlanFeatureSample feature="pieces">
              <SuspenseWrapper>
                <PieceSetsPage />
              </SuspenseWrapper>
            </PlanFeatureSample>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/pieces/piece-sets/:id',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Piece Set">
          <PlanFeatureSample feature="pieces">
            <SuspenseWrapper>
              <PieceSetDetailsPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/pieces/selector',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Piece selector">
          <SuspenseWrapper>
            <PieceSelectorPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/pieces/:pieceName',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Piece">
          <SuspenseWrapper>
            <PiecePage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/connections/global',
    element: <LegacyPathRedirect />,
  },
  {
    path: '/platform/templates',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Templates">
          <PlanFeatureSample feature="templates">
            <SuspenseWrapper>
              <PlatformTemplatesPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/general',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="General">
          <SuspenseWrapper>
            <GeneralPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/billing',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Billing">
          <SuspenseWrapper>
            <SettingsBilling />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/analytics',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Analytics">
          <SuspenseWrapper>
            <AnalyticsPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/usage',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Usage">
          <SuspenseWrapper>
            <SettingsUsage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/billing/success',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Billing">
          <Success />
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/billing/error',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Billing">
          <Error />
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/api-keys',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="API Keys">
          <PlanFeatureSample feature="apiKeys">
            <SuspenseWrapper>
              <ApiKeysPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/secret-managers',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Secret managers">
          <PlanFeatureSample feature="secretManagers">
            <SuspenseWrapper>
              <SecretManagersPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/agent-shield',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Agent Shield">
          <PlanFeatureGuard feature="agentShield">
            <SuspenseWrapper>
              <AgentShieldPolicyPage />
            </SuspenseWrapper>
          </PlanFeatureGuard>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/agent-shield/test',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Test Agent Shield">
          <PlanFeatureGuard feature="agentShield">
            <SuspenseWrapper>
              <AgentShieldTestPage />
            </SuspenseWrapper>
          </PlanFeatureGuard>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/agent-shield/events',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Agent Shield events">
          <PlanFeatureGuard feature="agentShield">
            <SuspenseWrapper>
              <AgentShieldEventsPage />
            </SuspenseWrapper>
          </PlanFeatureGuard>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/audit-log',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Audit Logs">
          <PlanFeatureSample feature="auditLogs">
            <SuspenseWrapper>
              <AuditLogsPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/embedding',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Embedding">
          <PlanFeatureSample feature="embedding">
            <SuspenseWrapper>
              <EmbedPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/sso',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Authentication">
          <PlanFeatureSample feature="sso">
            <SuspenseWrapper>
              <SSOPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/sso/saml',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Single sign-on">
          <PlanFeatureGuard feature="sso">
            <SuspenseWrapper>
              <SamlSetupPage />
            </SuspenseWrapper>
          </PlanFeatureGuard>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/users/roles',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Roles & Access">
          <PlanFeatureSample feature="projectRoles">
            <SuspenseWrapper>
              <ProjectRolePage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/workers',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Workers">
          <LegacyTabRedirect
            basePath="/platform/workers"
            tabPaths={WORKERS_TAB_PATHS}
          >
            <SuspenseWrapper>
              <SettingsWorkersPage section="health" />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/workers/groups',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Worker Groups">
          <LegacyTabRedirect
            basePath="/platform/workers"
            tabPaths={WORKERS_TAB_PATHS}
          >
            <SuspenseWrapper>
              <SettingsWorkersPage section="worker-groups" />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/health',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Health">
          <LegacyTabRedirect
            basePath="/platform/health"
            tabPaths={HEALTH_TAB_PATHS}
          >
            <SuspenseWrapper>
              <SettingsHealthPage section="system" />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/health/runs',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Runs Health">
          <LegacyTabRedirect
            basePath="/platform/health"
            tabPaths={HEALTH_TAB_PATHS}
          >
            <SuspenseWrapper>
              <SettingsHealthPage section="runs" />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/health/queue',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Queue Health">
          <LegacyTabRedirect
            basePath="/platform/health"
            tabPaths={HEALTH_TAB_PATHS}
          >
            <SuspenseWrapper>
              <SettingsHealthPage section="queue" />
            </SuspenseWrapper>
          </LegacyTabRedirect>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/configurations',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Configurations">
          <SuspenseWrapper>
            <PlatformConfigurationsPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/triggers',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Trigger Health">
          <SuspenseWrapper>
            <TriggerHealthPage />
          </SuspenseWrapper>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/platform/audit-log/streaming',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Event Streaming">
          <PlanFeatureSample feature="eventStreaming">
            <SuspenseWrapper>
              <EventDestinationsPage />
            </SuspenseWrapper>
          </PlanFeatureSample>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  ...[
    { path: '/platform/audit-log/streaming/new', title: 'New Destination' },
    { path: '/platform/audit-log/streaming/:id', title: 'Edit Destination' },
  ].map(({ path, title }) => ({
    path,
    element: (
      <PlatformAdminGuard>
        <PageTitle title={title}>
          <PlanFeatureGuard feature="eventStreaming">
            <SuspenseWrapper>
              <EventDestinationFormPage />
            </SuspenseWrapper>
          </PlanFeatureGuard>
        </PageTitle>
      </PlatformAdminGuard>
    ),
  })),
  ...[
    '/platform/setup/*',
    '/platform/security/*',
    '/platform/infrastructure/*',
    '/impact',
  ].map((path) => ({ path, element: <LegacyPathRedirect /> })),
].map((route) => ({
  ...route,
  handle: {
    ...shellHandles.platform,
    crumb: PLATFORM_CRUMBS.find(
      ([prefix]) =>
        route.path === prefix || route.path.startsWith(`${prefix}/`),
    )?.[1],
  },
}));

function SuspenseWrapper({ children }: { children: React.ReactNode }) {
  const page = useAdminPage();
  useAdminPageViewed(page);
  useAdminControlClicks(page);
  return <Suspense fallback={<RouteLoadingBar />}>{children}</Suspense>;
}

function useAdminPage(): string {
  const { pathname } = useLocation();
  return useMemo(
    () => matchRoutes(platformRoutes, pathname)?.[0]?.route.path ?? pathname,
    [pathname],
  );
}
