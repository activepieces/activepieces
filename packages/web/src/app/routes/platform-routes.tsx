import React, { Suspense, useMemo } from 'react';
import { matchRoutes, Navigate, useLocation } from 'react-router-dom';

import { AdminSectionId, AdminSectionScope } from '@/app/components/admin';
import { PageTitle } from '@/app/components/page-title';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { Error, Success } from '@/features/billing';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { shellHandles } from '@/lib/shell-handle';

import { PlatformAdminGuard } from '../guards/platform-admin-guard';

import { LegacyPathRedirect } from './platform/legacy-path-redirect';
import { LegacyTabRedirect } from './platform/legacy-tab-redirect';
import {
  PlanFeature,
  PlanFeatureGuard,
  PlanFeatureSample,
} from './platform/plan-feature-sample';
import { useAdminControlClicks } from './platform/use-admin-control-clicks';
import { useAdminPageViewed } from './platform/use-admin-page-viewed';

const AnalyticsPage = lazyWithRetry(() => import('./impact'), 'analytics');
const SettingsBilling = React.lazy(() =>
  import('./platform/billing').then((m) => ({ default: m.BillingPlanTab })),
);
const EventDestinationsPage = React.lazy(
  () => import('./platform/infra/event-destinations'),
);
const EventDestinationFormPage = React.lazy(
  () => import('./platform/infra/event-destinations/destination-form'),
);
const SettingsHealthPage = React.lazy(() => import('./platform/infra/health'));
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

export const platformRoutes = [
  {
    path: '/platform',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Admin">
          <Navigate to="/platform/projects" />
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  adminRoute({
    path: '/platform/projects',
    title: 'Projects',
    section: 'projects',
    page: <ProjectsPage />,
  }),
  adminRoute({
    path: '/platform/users',
    title: 'Members',
    section: 'members',
    page: <UsersPage />,
  }),
  adminRoute({
    path: '/platform/users/roles',
    title: 'Roles',
    section: 'members',
    sample: 'projectRoles',
    page: <ProjectRolePage />,
  }),
  adminRoute({
    path: '/platform/connections',
    title: 'Connections',
    section: 'connections',
    page: <PlatformConnectionsPage />,
  }),
  adminRoute({
    path: '/platform/ai',
    title: 'AI providers',
    section: 'ai',
    legacyTabs: { basePath: '/platform/ai', tabPaths: AI_TAB_PATHS },
    page: <AIProvidersPage section="providers" />,
  }),
  ...(
    [
      {
        path: '/platform/ai/capabilities',
        title: 'AI capabilities',
        aiSection: 'capabilities',
      },
      { path: '/platform/ai/tiers', title: 'AI tiers', aiSection: 'tiers' },
      { path: '/platform/ai/usage', title: 'AI usage', aiSection: 'usage' },
    ] as const
  ).map(({ path, title, aiSection }) =>
    adminRoute({
      path,
      title,
      section: 'ai',
      sample: 'aiProviders',
      legacyTabs: { basePath: '/platform/ai', tabPaths: AI_TAB_PATHS },
      page: <AIProvidersPage section={aiSection} />,
    }),
  ),
  adminRoute({
    path: '/platform/ai/usage/:dimension',
    title: 'AI usage',
    sample: 'aiProviders',
    page: <AIProvidersPage section="usage-list" />,
  }),
  adminRoute({
    path: '/platform/ai/usage/:dimension/:id',
    title: 'AI usage',
    sample: 'aiProviders',
    page: <AIProvidersPage section="usage-detail" />,
  }),
  adminRoute({
    path: '/platform/mcp',
    title: 'MCP tools',
    section: 'mcp',
    page: <PlatformMcpPage section="access" />,
  }),
  {
    path: '/platform/mcp/tools',
    element: <Navigate to="/platform/mcp" replace />,
  },
  adminRoute({
    path: '/platform/mcp/activity',
    title: 'MCP activity',
    section: 'mcp',
    page: <PlatformMcpPage section="activity" />,
  }),
  adminRoute({
    path: '/platform/pieces',
    title: 'Apps',
    section: 'apps',
    legacyTabs: { basePath: '/platform/pieces', tabPaths: PIECES_TAB_PATHS },
    page: <PiecesListPage />,
  }),
  adminRoute({
    path: '/platform/pieces/piece-sets',
    title: 'App sets',
    section: 'apps',
    sample: 'pieces',
    legacyTabs: { basePath: '/platform/pieces', tabPaths: PIECES_TAB_PATHS },
    page: <PieceSetsPage />,
  }),
  adminRoute({
    path: '/platform/pieces/piece-sets/:id',
    title: 'App set',
    sample: 'pieces',
    page: <PieceSetDetailsPage />,
  }),
  adminRoute({
    path: '/platform/templates',
    title: 'Templates',
    section: 'templates',
    sample: 'templates',
    page: <PlatformTemplatesPage />,
  }),
  adminRoute({
    path: '/platform/general',
    title: 'General',
    section: 'general',
    page: <GeneralPage />,
  }),
  adminRoute({
    path: '/platform/billing',
    title: 'Billing',
    section: 'billing',
    page: <SettingsBilling />,
  }),
  adminRoute({
    path: '/platform/analytics',
    title: 'Analytics',
    section: 'analytics',
    page: <AnalyticsPage />,
  }),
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
  adminRoute({
    path: '/platform/api-keys',
    title: 'API keys',
    section: 'api-keys',
    sample: 'apiKeys',
    page: <ApiKeysPage />,
  }),
  adminRoute({
    path: '/platform/secret-managers',
    title: 'Secret managers',
    section: 'secret-managers',
    sample: 'secretManagers',
    page: <SecretManagersPage />,
  }),
  adminRoute({
    path: '/platform/audit-log',
    title: 'Audit log',
    section: 'audit-log',
    sample: 'auditLogs',
    page: <AuditLogsPage />,
  }),
  adminRoute({
    path: '/platform/audit-log/streaming',
    title: 'Audit log streaming',
    section: 'audit-log',
    sample: 'eventStreaming',
    page: <EventDestinationsPage />,
  }),
  ...[
    { path: '/platform/audit-log/streaming/new', title: 'New destination' },
    { path: '/platform/audit-log/streaming/:id', title: 'Edit destination' },
  ].map(({ path, title }) =>
    adminRoute({
      path,
      title,
      guard: 'eventStreaming',
      page: <EventDestinationFormPage />,
    }),
  ),
  adminRoute({
    path: '/platform/embedding',
    title: 'Embedding',
    section: 'embedding',
    sample: 'embedding',
    page: <EmbedPage />,
  }),
  adminRoute({
    path: '/platform/sso',
    title: 'Sign-in',
    section: 'sign-in',
    sample: 'sso',
    page: <SSOPage />,
  }),
  adminRoute({
    path: '/platform/sso/saml',
    title: 'Single sign-on',
    guard: 'sso',
    page: <SamlSetupPage />,
  }),
  {
    path: '/platform/workers',
    element: (
      <PlatformAdminGuard>
        <LegacyTabRedirect
          basePath="/platform/workers"
          tabPaths={WORKERS_TAB_PATHS}
        >
          <KeepSearchRedirect to="/platform/health/workers" />
        </LegacyTabRedirect>
      </PlatformAdminGuard>
    ),
  },
  adminRoute({
    path: '/platform/workers/groups',
    title: 'Worker groups',
    section: 'worker-groups',
    page: <SettingsWorkersPage section="worker-groups" />,
  }),
  ...(
    [
      { path: '/platform/health', title: 'Health', healthSection: 'system' },
      {
        path: '/platform/health/runs',
        title: 'Runs health',
        healthSection: 'runs',
      },
      {
        path: '/platform/health/queue',
        title: 'Queue health',
        healthSection: 'queue',
      },
    ] as const
  ).map(({ path, title, healthSection }) =>
    adminRoute({
      path,
      title,
      section: 'health',
      legacyTabs: { basePath: '/platform/health', tabPaths: HEALTH_TAB_PATHS },
      page: <SettingsHealthPage section={healthSection} />,
    }),
  ),
  adminRoute({
    path: '/platform/health/workers',
    title: 'Workers health',
    section: 'health',
    page: <SettingsWorkersPage section="health" />,
  }),
  adminRoute({
    path: '/platform/health/triggers',
    title: 'Triggers health',
    section: 'health',
    page: <TriggerHealthPage />,
  }),
  ...[
    { path: '/platform/triggers', to: '/platform/health/triggers' },
    { path: '/platform/usage', to: '/platform/billing' },
    { path: '/platform/connections/global', to: '/platform/connections' },
    { path: '/platform/configurations', to: '/platform/general' },
  ].map(({ path, to }) => ({
    path,
    element: (
      <PlatformAdminGuard>
        <KeepSearchRedirect to={to} />
      </PlatformAdminGuard>
    ),
  })),
  ...[
    '/platform/setup/*',
    '/platform/security/*',
    '/platform/infrastructure/*',
    '/impact',
  ].map((path) => ({ path, element: <LegacyPathRedirect /> })),
].map((route) => ({ ...route, handle: shellHandles.platform }));

function adminRoute({
  path,
  title,
  section,
  sample,
  guard,
  legacyTabs,
  page,
}: AdminRouteSpec) {
  const suspended = <SuspenseWrapper>{page}</SuspenseWrapper>;
  const locked = sample ? (
    <PlanFeatureSample feature={sample}>{suspended}</PlanFeatureSample>
  ) : guard ? (
    <PlanFeatureGuard feature={guard}>{suspended}</PlanFeatureGuard>
  ) : (
    suspended
  );
  const redirected = legacyTabs ? (
    <LegacyTabRedirect
      basePath={legacyTabs.basePath}
      tabPaths={legacyTabs.tabPaths}
    >
      {locked}
    </LegacyTabRedirect>
  ) : (
    locked
  );
  return {
    path,
    element: (
      <PlatformAdminGuard>
        <PageTitle title={title}>
          {section ? (
            <AdminSectionScope id={section}>{redirected}</AdminSectionScope>
          ) : (
            redirected
          )}
        </PageTitle>
      </PlatformAdminGuard>
    ),
  };
}

function KeepSearchRedirect({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash }} replace />;
}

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

type AdminRouteSpec = {
  path: string;
  title: string;
  section?: AdminSectionId;
  sample?: PlanFeature;
  guard?: PlanFeature;
  legacyTabs?: { basePath: string; tabPaths: Record<string, string> };
  page: React.ReactNode;
};
