/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute, jest-dom/prefer-to-have-text-content, jest-dom/prefer-enabled-disabled -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { act, cleanup, render, screen } from '@testing-library/react';
import * as React from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShellRoute } from '@/app/components/app-shell';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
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
  AppSidebar: () => <nav aria-label="App sidebar" />,
}));

vi.mock('@/hooks/authorization-hooks', () => ({
  useIsPlatformAdmin: () => session.isAdmin,
}));

vi.mock(
  '@/app/components/project-layout/project-dashboard-layout-header',
  () => ({
    ProjectDashboardLayoutHeader: () => null,
  }),
);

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

vi.mock('@/app/components/chat-panel/chat-window', () => ({
  ChatPanel: () => {
    const open = useChatPanel((s) => s.open);
    const mode = useChatPanel((s) => s.mode);
    return (
      <aside aria-label="Chat" data-open={String(open)} data-mode={mode} />
    );
  },
  useChatWidth: () => 'closed',
}));

vi.mock('@/app/components/shell-header', () => ({
  ShellHeader: () => <header>Shell header</header>,
  useShellHeaderShown: () => true,
}));

vi.mock('@/app/components/chat-panel/chat-content-column', () => ({
  ChatContentColumn: ({ children }: React.PropsWithChildren) => <>{children}</>,
  PageSkeleton: () => null,
}));

vi.mock('@/lib/error-reporting', () => ({
  errorReporting: { report: vi.fn() },
}));

vi.mock('@/hooks/use-session-project-id', () => ({
  useSessionProjectId: () => null,
}));

describe('AppShellRoute chat on admin pages', () => {
  beforeEach(() => {
    session.isAdmin = true;
    useChatPanel.setState({ open: false, mode: 'left' });
  });

  afterEach(cleanup);

  it('shows the chat and header to an admin on an admin route', () => {
    renderAt({ path: '/platform/projects' });

    expect(screen.getByText('Admin page')).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Chat' })).toBeTruthy();
    expect(screen.getByText('Shell header')).toBeTruthy();
  });

  it('sends a member to the home page without mounting the chat', () => {
    session.isAdmin = false;
    renderAt({ path: '/platform/projects' });

    expect(screen.getByText('Home page')).toBeTruthy();
    expect(screen.queryByText('Admin page')).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Chat' })).toBeNull();
  });

  it('shows the chat and header on a project page', () => {
    renderAt({ path: '/flows' });

    expect(screen.getByRole('complementary', { name: 'Chat' })).toBeTruthy();
    expect(screen.getByText('Shell header')).toBeTruthy();
  });

  it('restores the dock as it was when returning from admin', async () => {
    useChatPanel.setState({ open: true, mode: 'right' });
    const view = renderAt({ path: '/flows' });

    await act(() => view.navigate('/platform/projects'));
    await act(() => view.navigate('/flows'));
    const chat = screen.getByRole('complementary', { name: 'Chat' });
    expect(chat.getAttribute('data-open')).toBe('true');
    expect(chat.getAttribute('data-mode')).toBe('right');
    expect(useChatPanel.getState().open).toBe(true);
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
