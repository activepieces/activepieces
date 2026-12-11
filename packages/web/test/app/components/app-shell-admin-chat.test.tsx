/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute, jest-dom/prefer-to-have-text-content, jest-dom/prefer-enabled-disabled -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { act, cleanup, render, screen } from '@testing-library/react';
import * as React from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShellRoute } from '@/app/components/app-shell';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { shellHandles } from '@/lib/shell-handle';

const session = vi.hoisted(() => ({ isAdmin: true }));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/templates', () => ({
  templatesHooks: {
    useTemplate: () => ({ data: undefined, isPending: false }),
  },
}));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: {
    isLoggedIn: () => true,
    subscribe: () => () => undefined,
    getCurrentUserId: () => 'u1',
    getPlatformId: () => 'pl1',
    getProjectId: () => 'p1',
    getToken: () => 'token',
    appendProjectRoutePrefix: (path: string) => `/projects/p1${path}`,
  },
}));

vi.mock('@/app/components/allow-logged-in-user-only-guard', () => ({
  AllowOnlyLoggedInUserOnlyGuard: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
}));

vi.mock('@/components/providers/socket-provider', () => ({
  SocketProvider: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

vi.mock('@/app/components/global-search/global-search-context', () => ({
  GlobalSearchProvider: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
}));

vi.mock('@/app/components/sidebar/app-sidebar', () => ({
  ShellSidebarProvider: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
  AppSidebar: () => <nav aria-label="App sidebar" />,
}));

vi.mock('@/hooks/authorization-hooks', () => ({
  useIsPlatformAdmin: () => session.isAdmin,
}));

vi.mock('@/components/ui/sidebar-shadcn', () => ({
  SidebarInset: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: false } }),
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({ platform: { plan: { chatEnabled: true } } }),
  },
}));

vi.mock('@/features/billing', () => ({
  CreditsUsageAlert: () => null,
  ManagePlanDialog: () => null,
  SelfServeTrialDialog: () => null,
  SelfServeTrialEndingAlert: () => null,
}));

vi.mock('@/features/members', () => ({
  InviteRewardButton: () => null,
  InviteRewardNotifier: () => null,
  useInviteOffer: () => ({
    rewards: {},
    openInvite: () => undefined,
    dialog: null,
  }),
}));

vi.mock('@/features/projects', () => ({
  projectCollectionUtils: { useHasAccessToProject: () => true },
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: 'ce' }) },
}));

vi.mock('@/app/components/shell/assistant-column', () => ({
  AssistantColumn: () => {
    const open = useAssistantPanel((s) => s.open);
    return open ? <aside aria-label="Assistant" /> : null;
  },
  AssistantSheet: () => null,
  AssistantFab: () => null,
  useAssistantShortcut: () => undefined,
}));

vi.mock('@/app/components/shell/shell-header', () => ({
  ShellHeader: () => <header>Shell header</header>,
}));

vi.mock('@/app/components/shell/phone-tab-bar', () => ({
  PhoneTabBar: () => null,
}));

vi.mock('@/app/components/shell/right-column', () => ({
  useAssistantInSharedColumn: () => false,
}));

vi.mock('@/features/assistant/use-assistant-available', () => ({
  useAssistantAvailable: () => true,
}));

vi.mock('@/features/workspace/lib/window-size-hooks', () => ({
  windowSizeHooks: { useIsPhone: () => false },
}));

vi.mock('@/lib/error-reporting', () => ({
  errorReporting: { report: vi.fn() },
}));

vi.mock('@/hooks/use-session-project-id', () => ({
  useSessionProjectId: () => null,
}));

describe('AppShellRoute Assistant on admin pages', () => {
  beforeEach(() => {
    session.isAdmin = true;
    useAssistantPanel.setState({ open: true });
  });

  afterEach(cleanup);

  it('docks the Assistant for an admin on an admin route, without the page header', () => {
    renderAt({ path: '/platform/projects' });

    expect(screen.getByText('Admin page')).toBeTruthy();
    expect(
      screen.getByRole('complementary', { name: 'Assistant' }),
    ).toBeTruthy();
    expect(screen.queryByText('Shell header')).toBeNull();
  });

  it('sends a member to the home page without mounting the Assistant', () => {
    session.isAdmin = false;
    renderAt({ path: '/platform/projects' });

    expect(screen.getByText('Home page')).toBeTruthy();
    expect(screen.queryByText('Admin page')).toBeNull();
    expect(
      screen.queryByRole('complementary', { name: 'Assistant' }),
    ).toBeNull();
  });

  it('shows the header and the Assistant on a project page', () => {
    renderAt({ path: '/flows' });

    expect(screen.getByText('Shell header')).toBeTruthy();
    expect(
      screen.getByRole('complementary', { name: 'Assistant' }),
    ).toBeTruthy();
  });

  it('keeps the Assistant open when returning from admin', async () => {
    const view = renderAt({ path: '/flows' });

    await act(() => view.navigate('/platform/projects'));
    await act(() => view.navigate('/flows'));
    expect(
      screen.getByRole('complementary', { name: 'Assistant' }),
    ).toBeTruthy();
    expect(useAssistantPanel.getState().open).toBe(true);
  });
});

function renderAt({ path }: { path: string }) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Home page</p> },
      {
        element: <AppShellRoute />,
        children: [
          {
            path: '/platform/projects',
            handle: shellHandles.platform,
            element: <p>Admin page</p>,
          },
          {
            path: '/flows',
            handle: shellHandles.project,
            element: <p>Flows page</p>,
          },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
