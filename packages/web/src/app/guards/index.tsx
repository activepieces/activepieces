import { Permission } from '@activepieces/core-utils';
import { lazy, Suspense, useEffect } from 'react';
import {
  Navigate,
  Outlet,
  RouterProvider,
  createBrowserRouter,
  createMemoryRouter,
  useLocation,
} from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { authRoutes } from '@/app/routes/auth-routes';
import { platformRoutes } from '@/app/routes/platform-routes';
import { projectRoutes } from '@/app/routes/project-routes';
import { publicRoutes, templateRoutes } from '@/app/routes/public-routes';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { useEmbedding } from '@/components/providers/embed-provider';
import {
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { routeLocation } from '@/lib/route-location';
import { ALL_FLOWS_ROUTE, ALL_TABLES_ROUTE } from '@/lib/route-utils';
import { shellHandles } from '@/lib/shell-handle';

import { AppShellRoute } from '../components/app-shell';
import { AppToaster } from '../components/app-toaster';
import { RouteErrorBoundary } from '../components/global-error-boundary';

import { AgentsFlagGuard } from './agents-flag-guard';
import { DefaultRoute } from './default-route';
import { HideTablesGuard } from './hide-tables-guard';
import { RoutePermissionGuard } from './permission-guard';
import { TokenCheckerWrapper } from './project-route-wrapper';

const chatElement = <PageTitle title="Chat">{null}</PageTitle>;

const chatRoutes = [
  { path: '/chat', handle: shellHandles.chat, element: <ChatHome /> },
  {
    path: '/chat/:conversationId',
    handle: shellHandles.chat,
    element: chatElement,
  },
];

const AgentsPage = lazyWithRetry(
  () => import('@/app/routes/agents').then((m) => ({ default: m.AgentsPage })),
  'agents',
);

const agentRoutes = [
  {
    path: '/agents',
    handle: shellHandles.project,
    element: (
      <AgentsFlagGuard>
        <RoutePermissionGuard requiredPermissions={[Permission.READ_AGENT]}>
          <PageTitle title="Agents">
            <Suspense fallback={<RouteLoadingBar />}>
              <AgentsPage />
            </Suspense>
          </PageTitle>
        </RoutePermissionGuard>
      </AgentsFlagGuard>
    ),
  },
];

const AllFlowsPage = lazyWithRetry(
  () =>
    import('@/app/routes/all-items/all-flows-page').then((m) => ({
      default: m.AllFlowsPage,
    })),
  'all-flows',
);

const AllTablesPage = lazyWithRetry(
  () =>
    import('@/app/routes/all-items/all-tables-page').then((m) => ({
      default: m.AllTablesPage,
    })),
  'all-tables',
);

const allItemsRoutes = [
  {
    path: ALL_FLOWS_ROUTE,
    handle: shellHandles.project,
    element: (
      <RoutePermissionGuard requiredPermissions={[Permission.READ_FLOW]}>
        <PageTitle title="Workflows">
          <Suspense fallback={<RouteLoadingBar />}>
            <AllFlowsPage />
          </Suspense>
        </PageTitle>
      </RoutePermissionGuard>
    ),
  },
  {
    path: ALL_TABLES_ROUTE,
    handle: shellHandles.project,
    element: (
      <HideTablesGuard>
        <RoutePermissionGuard requiredPermissions={[Permission.READ_TABLE]}>
          <PageTitle title="Tables">
            <Suspense fallback={<RouteLoadingBar />}>
              <AllTablesPage />
            </Suspense>
          </PageTitle>
        </RoutePermissionGuard>
      </HideTablesGuard>
    ),
  },
];

const AccountSettingsPage = lazyWithRetry(
  () =>
    import('@/app/routes/account-settings').then((m) => ({
      default: m.AccountSettingsPage,
    })),
  'account-settings',
);

const accountRoutes = [
  {
    path: '/account-settings',
    handle: shellHandles.project,
    element: (
      <PageTitle title="Account Settings">
        <Suspense fallback={<RouteLoadingBar />}>
          <AccountSettingsPage />
        </Suspense>
      </PageTitle>
    ),
  },
];

const CrashTestPage = import.meta.env.DEV
  ? lazy(() =>
      import('../routes/crash-test').then((m) => ({
        default: m.CrashTestPage,
      })),
    )
  : null;

const devRoutes =
  import.meta.env.DEV && CrashTestPage
    ? [
        {
          path: '/__crashtest',
          element: (
            <Suspense fallback={<RouteLoadingBar />}>
              <CrashTestPage />
            </Suspense>
          ),
        },
      ]
    : [];

const shellRoutes = [
  ...chatRoutes,
  ...agentRoutes,
  ...allItemsRoutes,
  ...accountRoutes,
  ...projectRoutes,
  ...platformRoutes,
  ...templateRoutes,
  {
    path: '/projects/:projectId',
    handle: shellHandles.projectRedirect,
    element: (
      <TokenCheckerWrapper>
        <DefaultRoute></DefaultRoute>
      </TokenCheckerWrapper>
    ),
  },
  {
    path: '/*',
    handle: shellHandles.publicRedirect,
    element: (
      <PageTitle title="Redirect">
        <DefaultRoute></DefaultRoute>
      </PageTitle>
    ),
  },
];

const routes = [
  {
    element: <AppRoot />,
    errorElement: <RouteErrorBoundary />,
    children: [
      ...[...devRoutes, ...publicRoutes, ...authRoutes].map(withErrorElement),
      {
        element: <AppShellRoute />,
        errorElement: <RouteErrorBoundary />,
        children: shellRoutes.map(withErrorElement),
      },
    ],
  },
];

export const memoryRouter = createMemoryRouter(routes);
const browserRouter = createBrowserRouter(routes);
routeLocation.track(memoryRouter);
routeLocation.track(browserRouter);

const ApRouter = () => {
  const { embedState } = useEmbedding();
  const router = embedState.isEmbedded ? memoryRouter : browserRouter;
  useEffect(() => chatPanelUtils.followRouter(router), [router]);
  return <RouterProvider router={router}></RouterProvider>;
};

export { ApRouter };

function AppRoot() {
  return (
    <>
      <Outlet />
      <AppToaster />
    </>
  );
}

function ChatHome() {
  const conversationId = useChatPanel((s) => s.conversationId);
  const { state } = useLocation();
  if (conversationId !== null) {
    return (
      <Navigate
        to={chatPanelUtils.routeFor(conversationId)}
        replace
        state={state}
      />
    );
  }
  return chatElement;
}

function withErrorElement<T extends object>(route: T) {
  return { errorElement: <RouteErrorBoundary />, ...route };
}
