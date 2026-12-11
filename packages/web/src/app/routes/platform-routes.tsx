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
const WORKERS_TAB_PATHS = {
  health: 'health/workers',
  'worker-groups': 'worker-groups',
};
const AI_TAB_PATHS = {
  providers: '',
  capabilities: 'capabilities',
  tiers: 'tiers',
  usage: 'usage',
};
const PIECES_TAB_PATHS = { pieces: '', 'piece-sets': 'piece-sets' };

export const platformRoutes = [
  adminRoute({
    path: '/settings/org/spaces',
    title: 'Spaces',
    section: 'projects',
    page: <ProjectsPage />,
  }),
  adminRoute({
    path: '/settings/org/people',
    title: 'People',
    section: 'members',
    page: <UsersPage />,
  }),
  adminRoute({
    path: '/settings/org/people/roles',
    title: 'Roles',
    section: 'members',
    sample: 'projectRoles',
    page: <ProjectRolePage />,
  }),
  adminRoute({
    path: '/settings/org/connections',
    title: 'Connections',
    section: 'connections',
    page: <PlatformConnectionsPage />,
  }),
  adminRoute({
    path: '/settings/org/ai',
    title: 'AI providers',
    section: 'ai',
    legacyTabs: { basePath: '/settings/org/ai', tabPaths: AI_TAB_PATHS },
    page: <AIProvidersPage section="providers" />,
  }),
  ...(
    [
      {
        path: '/settings/org/ai/capabilities',
        title: 'AI capabilities',
        aiSection: 'capabilities',
      },
      { path: '/settings/org/ai/tiers', title: 'AI tiers', aiSection: 'tiers' },
      { path: '/settings/org/ai/usage', title: 'AI usage', aiSection: 'usage' },
    ] as const
  ).map(({ path, title, aiSection }) =>
    adminRoute({
      path,
      title,
      section: 'ai',
      sample: 'aiProviders',
      legacyTabs: { basePath: '/settings/org/ai', tabPaths: AI_TAB_PATHS },
      page: <AIProvidersPage section={aiSection} />,
    }),
  ),
  adminRoute({
    path: '/settings/org/ai/usage/:dimension',
    title: 'AI usage',
    sample: 'aiProviders',
    page: <AIProvidersPage section="usage-list" />,
  }),
  adminRoute({
    path: '/settings/org/ai/usage/:dimension/:id',
    title: 'AI usage',
    sample: 'aiProviders',
    page: <AIProvidersPage section="usage-detail" />,
  }),
  adminRoute({
    path: '/settings/org/mcp',
    title: 'MCP tools',
    section: 'mcp',
    page: <PlatformMcpPage section="access" />,
  }),
  {
    path: '/settings/org/mcp/tools',
    element: <Navigate to="/settings/org/mcp" replace />,
  },
  adminRoute({
    path: '/settings/org/mcp/activity',
    title: 'MCP activity',
    section: 'mcp',
    page: <PlatformMcpPage section="activity" />,
  }),
  adminRoute({
    path: '/settings/org/apps',
    title: 'Apps',
    section: 'apps',
    legacyTabs: { basePath: '/settings/org/apps', tabPaths: PIECES_TAB_PATHS },
    page: <PiecesListPage />,
  }),
  adminRoute({
    path: '/settings/org/apps/sets',
    title: 'App sets',
    section: 'apps',
    sample: 'pieces',
    legacyTabs: { basePath: '/settings/org/apps', tabPaths: PIECES_TAB_PATHS },
    page: <PieceSetsPage />,
  }),
  adminRoute({
    path: '/settings/org/apps/sets/:id',
    title: 'App set',
    sample: 'pieces',
    page: <PieceSetDetailsPage />,
  }),
  adminRoute({
    path: '/settings/org/templates',
    title: 'Templates',
    section: 'templates',
    sample: 'templates',
    page: <PlatformTemplatesPage />,
  }),
  adminRoute({
    path: '/settings/org/general',
    title: 'General',
    section: 'general',
    page: <GeneralPage />,
  }),
  adminRoute({
    path: '/settings/org/billing',
    title: 'Billing',
    section: 'billing',
    page: <SettingsBilling />,
  }),
  adminRoute({
    path: '/settings/org/analytics',
    title: 'Analytics',
    section: 'analytics',
    page: <AnalyticsPage />,
  }),
  {
    path: '/settings/org/billing/success',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Billing">
          <Success />
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  {
    path: '/settings/org/billing/error',
    element: (
      <PlatformAdminGuard>
        <PageTitle title="Billing">
          <Error />
        </PageTitle>
      </PlatformAdminGuard>
    ),
  },
  adminRoute({
    path: '/settings/org/api-keys',
    title: 'API keys',
    section: 'api-keys',
    sample: 'apiKeys',
    page: <ApiKeysPage />,
  }),
  adminRoute({
    path: '/settings/org/secret-managers',
    title: 'Secret managers',
    section: 'secret-managers',
    sample: 'secretManagers',
    page: <SecretManagersPage />,
  }),
  adminRoute({
    path: '/settings/org/audit-log',
    title: 'Audit log',
    section: 'audit-log',
    sample: 'auditLogs',
    page: <AuditLogsPage />,
  }),
  adminRoute({
    path: '/settings/org/audit-log/streaming',
    title: 'Audit log streaming',
    section: 'audit-log',
    sample: 'eventStreaming',
    page: <EventDestinationsPage />,
  }),
  ...[
    { path: '/settings/org/audit-log/streaming/new', title: 'New destination' },
    {
      path: '/settings/org/audit-log/streaming/:id',
      title: 'Edit destination',
    },
  ].map(({ path, title }) =>
    adminRoute({
      path,
      title,
      guard: 'eventStreaming',
      page: <EventDestinationFormPage />,
    }),
  ),
  adminRoute({
    path: '/settings/org/embedding',
    title: 'Embedding',
    section: 'embedding',
    sample: 'embedding',
    page: <EmbedPage />,
  }),
  adminRoute({
    path: '/settings/org/sign-in',
    title: 'Sign-in',
    section: 'sign-in',
    sample: 'sso',
    page: <SSOPage />,
  }),
  adminRoute({
    path: '/settings/org/sign-in/saml',
    title: 'Single sign-on',
    guard: 'sso',
    page: <SamlSetupPage />,
  }),
  {
    path: '/settings/system/workers',
    element: (
      <PlatformAdminGuard>
        <LegacyTabRedirect
          basePath="/settings/system"
          tabPaths={WORKERS_TAB_PATHS}
        >
          <KeepSearchRedirect to="/settings/system/health/workers" />
        </LegacyTabRedirect>
      </PlatformAdminGuard>
    ),
  },
  adminRoute({
    path: '/settings/system/worker-groups',
    title: 'Worker groups',
    section: 'worker-groups',
    page: <SettingsWorkersPage section="worker-groups" />,
  }),
  ...(
    [
      {
        path: '/settings/system/health',
        title: 'Health',
        healthSection: 'system',
      },
      {
        path: '/settings/system/health/runs',
        title: 'Runs health',
        healthSection: 'runs',
      },
      {
        path: '/settings/system/health/queue',
        title: 'Queue health',
        healthSection: 'queue',
      },
    ] as const
  ).map(({ path, title, healthSection }) =>
    adminRoute({
      path,
      title,
      section: 'health',
      legacyTabs: {
        basePath: '/settings/system/health',
        tabPaths: HEALTH_TAB_PATHS,
      },
      page: <SettingsHealthPage section={healthSection} />,
    }),
  ),
  adminRoute({
    path: '/settings/system/health/workers',
    title: 'Workers health',
    section: 'health',
    page: <SettingsWorkersPage section="health" />,
  }),
  adminRoute({
    path: '/settings/system/health/triggers',
    title: 'Triggers health',
    section: 'health',
    page: <TriggerHealthPage />,
  }),
];

export const platformLegacyRoutes = [
  '/platform',
  '/platform/*',
  '/impact',
  '/impact/*',
].map((path) => ({
  path,
  handle: shellHandles.project,
  element: <LegacyPathRedirect />,
}));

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
