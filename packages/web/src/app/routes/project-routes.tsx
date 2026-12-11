import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import React, { Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { useEmbedding } from '@/components/providers/embed-provider';
import { useAgentsNavVisible } from '@/features/agents';
import { projectCollectionUtils } from '@/features/projects';
import { ApTableStateProvider } from '@/features/tables';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { shellHandles } from '@/lib/shell-handle';

import { AfterImportFlowRedirect } from '../guards/after-import-flow-redirect';
import { AgentsFlagGuard } from '../guards/agents-flag-guard';
import { RoutePermissionGuard } from '../guards/permission-guard';
import { ProjectRouterWrapper } from '../guards/project-route-wrapper';

import { ApprovalsPage } from './approvals';
import { AutomationsPage } from './automations';
import { HomePage } from './home';
import { NeedsAttentionPage } from './home/attention-page';
import { LegacyPiecesRedirect } from './mcp-server/legacy-pieces-redirect';
import { McpReachGuard } from './mcp-server/mcp-reach-guard';
import { RedirectKeepingLocation } from './redirect-keeping-location';

const AgentEditorPage = lazyWithRetry(
  () => import('./agents/id').then((m) => ({ default: m.AgentEditorPage })),
  'agent-editor',
);
const FlowBuilderPage = lazyWithRetry(
  () => import('./flows/id').then((m) => ({ default: m.FlowBuilderPage })),
  'flow-builder',
);
const McpServerPage = lazyWithRetry(() => import('./mcp-server'), 'mcp-server');
const ProjectReleasesPage = lazyWithRetry(
  () =>
    import('./project-release').then((m) => ({
      default: m.ProjectReleasesPage,
    })),
  'project-releases',
);
const ViewRelease = lazyWithRetry(
  () => import('./project-release/view-release'),
  'view-release',
);
const RunsPage = lazyWithRetry(
  () => import('./runs').then((m) => ({ default: m.RunsPage })),
  'runs',
);
const FlowRunPage = lazyWithRetry(
  () => import('./runs/id').then((m) => ({ default: m.FlowRunPage })),
  'flow-run',
);
const ApTableEditorPage = lazyWithRetry(
  () => import('./tables/id').then((m) => ({ default: m.ApTableEditorPage })),
  'table-editor',
);

const ConnectionsAndVariablesPage = lazyWithRetry(
  () =>
    import('./connections/connections-and-variables').then((m) => ({
      default: m.ConnectionsAndVariablesPage,
    })),
  'connections',
);
const ProjectSettingsPage = lazyWithRetry(
  () => import('./settings').then((m) => ({ default: m.ProjectSettingsPage })),
  'project-settings',
);

function RunsRoute() {
  return (
    <div className="flex flex-col">
      <ProjectPageHeader title={t('Runs')} />
      <RunsPage />
    </div>
  );
}

function SuspenseWrapper({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<RouteLoadingBar />}>{children}</Suspense>;
}

function HideTablesGuard({ children }: { children: React.ReactNode }) {
  const { embedState } = useEmbedding();
  if (embedState.hideTables) {
    return <Navigate to={routesThatRequireProjectId.flows} replace />;
  }
  return <>{children}</>;
}

function ApprovalsGuard({ children }: { children: React.ReactNode }) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  if (!platform.plan.environmentsEnabled || !project.sensitive) {
    return <Navigate to={routesThatRequireProjectId.flows} replace />;
  }
  return <>{children}</>;
}

function ReleasesGuard({ children }: { children: React.ReactNode }) {
  const { project } = projectCollectionUtils.useCurrentProject();
  if (!project.releasesEnabled) {
    return <Navigate to={routesThatRequireProjectId.flows} replace />;
  }
  return (
    <RoutePermissionGuard requiredPermissions={Permission.READ_PROJECT_RELEASE}>
      {children}
    </RoutePermissionGuard>
  );
}

const agentEditorElement = (
  <AgentsFlagGuard>
    <RoutePermissionGuard requiredPermissions={[Permission.READ_AGENT]}>
      <PageTitle title="Agent">
        <SuspenseWrapper>
          <AgentEditorPage />
        </SuspenseWrapper>
      </PageTitle>
    </RoutePermissionGuard>
  </AgentsFlagGuard>
);

export const projectRoutes = [
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.home,
    handle: shellHandles.project,
    element: (
      <PageTitle title="Home">
        <HomePage />
      </PageTitle>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.homeAttention,
    handle: shellHandles.project,
    element: (
      <PageTitle title="Needs attention">
        <NeedsAttentionPage />
      </PageTitle>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleAgent,
    handle: shellHandles.project,
    element: agentEditorElement,
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleAgentRuns,
    handle: shellHandles.project,
    element: agentEditorElement,
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.automations,
    handle: shellHandles.project,
    element: <AutomationsRedirect />,
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.flows,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={Permission.READ_FLOW}>
        <PageTitle title="Flows">
          <SuspenseWrapper>
            <AutomationsPage kind="flow" />
          </SuspenseWrapper>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleFlow,
    handle: shellHandles.builder,
    element: (
      <RoutePermissionGuard requiredPermissions={Permission.READ_FLOW}>
        <PageTitle title="Builder">
          <SuspenseWrapper>
            <FlowBuilderPage />
          </SuspenseWrapper>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: '/flow-import-redirect/:flowId',
    handle: shellHandles.builder,
    element: <AfterImportFlowRedirect></AfterImportFlowRedirect>,
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleRun,
    handle: shellHandles.builder,
    element: (
      <RoutePermissionGuard requiredPermissions={Permission.READ_RUN}>
        <PageTitle title="Flow Run">
          <SuspenseWrapper>
            <FlowRunPage />
          </SuspenseWrapper>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.runs,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={Permission.READ_RUN}>
        <PageTitle title="Runs">
          <SuspenseWrapper>
            <RunsRoute />
          </SuspenseWrapper>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleRelease,
    handle: shellHandles.project,
    element: (
      <ReleasesGuard>
        <PageTitle title="Releases">
          <SuspenseWrapper>
            <ViewRelease />
          </SuspenseWrapper>
        </PageTitle>
      </ReleasesGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.tables,
    handle: shellHandles.project,
    element: (
      <HideTablesGuard>
        <RoutePermissionGuard requiredPermissions={Permission.READ_TABLE}>
          <PageTitle title="Tables">
            <SuspenseWrapper>
              <AutomationsPage kind="table" />
            </SuspenseWrapper>
          </PageTitle>
        </RoutePermissionGuard>
      </HideTablesGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.singleTable,
    handle: shellHandles.builder,
    element: (
      <HideTablesGuard>
        <RoutePermissionGuard requiredPermissions={Permission.READ_TABLE}>
          <PageTitle title="Table">
            <ApTableStateProvider>
              <SuspenseWrapper>
                <ApTableEditorPage />
              </SuspenseWrapper>
            </ApTableStateProvider>
          </PageTitle>
        </RoutePermissionGuard>
      </HideTablesGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.connections,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard
        requiredPermissions={[
          Permission.READ_APP_CONNECTION,
          Permission.READ_VARIABLE,
        ]}
      >
        <PageTitle title="Connections">
          <SuspenseWrapper>
            <ConnectionsAndVariablesPage />
          </SuspenseWrapper>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.variables,
    handle: shellHandles.project,
    element: (
      <RedirectKeepingLocation
        to={`${routesThatRequireProjectId.connections}?view=variables`}
      />
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.releases,
    handle: shellHandles.project,
    element: (
      <ReleasesGuard>
        <PageTitle title="Releases">
          <SuspenseWrapper>
            <ProjectReleasesPage />
          </SuspenseWrapper>
        </PageTitle>
      </ReleasesGuard>
    ),
  }),
  ...ProjectRouterWrapper({
    path: routesThatRequireProjectId.approvals,
    handle: shellHandles.project,
    element: (
      <ApprovalsGuard>
        <RoutePermissionGuard requiredPermissions={Permission.READ_FLOW}>
          <PageTitle title="Approvals">
            <SuspenseWrapper>
              <ApprovalsPage />
            </SuspenseWrapper>
          </PageTitle>
        </RoutePermissionGuard>
      </ApprovalsGuard>
    ),
  }),
  ...[
    routesThatRequireProjectId.settings,
    routesThatRequireProjectId.settingsSection,
  ].flatMap((path) =>
    ProjectRouterWrapper({
      path,
      handle: shellHandles.project,
      element: (
        <PageTitle title="Settings">
          <SuspenseWrapper>
            <ProjectSettingsPage />
          </SuspenseWrapper>
        </PageTitle>
      ),
    }),
  ),
  {
    path: '/mcp-server/pieces',
    handle: shellHandles.project,
    element: <LegacyPiecesRedirect />,
  },
  ...[
    routesThatRequireProjectId.mcp,
    routesThatRequireProjectId.mcpTab,
  ].flatMap((path) =>
    ProjectRouterWrapper({
      path,
      handle: shellHandles.project,
      element: (
        <McpReachGuard>
          <PageTitle title="MCP">
            <SuspenseWrapper>
              <McpServerPage />
            </SuspenseWrapper>
          </PageTitle>
        </McpReachGuard>
      ),
    }),
  ),
];

function AutomationsRedirect() {
  const { search } = useLocation();
  const { checkAccess } = useAuthorization();
  const { embedState } = useEmbedding();
  const agentsVisible = useAgentsNavVisible();
  const types = new URLSearchParams(search).getAll('type');
  const onlyTables =
    types.length > 0 && types.every((type) => type === 'table');
  const canReadFlows = checkAccess(Permission.READ_FLOW);
  const canReadTables =
    checkAccess(Permission.READ_TABLE) && !embedState.hideTables;
  const target = firstReadableList({
    canReadFlows,
    canReadTables,
    agentsVisible,
    tablesFirst: onlyTables,
  });
  return <RedirectKeepingLocation to={target} dropParams={['type']} />;
}

function firstReadableList({
  canReadFlows,
  canReadTables,
  agentsVisible,
  tablesFirst,
}: {
  canReadFlows: boolean;
  canReadTables: boolean;
  agentsVisible: boolean;
  tablesFirst: boolean;
}): string {
  const lists = [
    { to: routesThatRequireProjectId.flows, can: canReadFlows },
    { to: routesThatRequireProjectId.tables, can: canReadTables },
    { to: '/agents', can: agentsVisible },
  ];
  const ordered = tablesFirst ? [lists[1], lists[0], lists[2]] : lists;
  return (
    ordered.find((list) => list.can)?.to ?? routesThatRequireProjectId.flows
  );
}
