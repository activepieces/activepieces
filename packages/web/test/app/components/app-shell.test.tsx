/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document, jest-dom/prefer-to-have-text-content, testing-library/no-manual-cleanup -- @testing-library/jest-dom is not a dependency of packages/web and this setup has no auto cleanup */
import { TemplateType } from '@activepieces/shared';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import * as React from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShellRoute } from '@/app/components/app-shell';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { shellHandles } from '@/lib/shell-handle';

const template = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const pending: TemplateQuery = { data: undefined, isPending: true };
  const store = {
    query: pending,
    set: (query: TemplateQuery) => {
      store.query = query;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
});
const pageRenders = vi.hoisted(() => ({ count: 0 }));
const chat = vi.hoisted(() => ({ on: false, crash: false }));
const admin = vi.hoisted(() => ({ value: false }));
const sidebarModes = vi.hoisted((): string[] => []);

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/templates', () => ({
  templatesHooks: {
    useTemplate: () =>
      React.useSyncExternalStore(template.subscribe, () => template.query),
  },
}));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: {
    isLoggedIn: () => true,
    getCurrentUserId: () => null,
    getPlatformId: () => null,
    getToken: () => null,
    subscribe: () => () => undefined,
    appendProjectRoutePrefix: (path: string) => path,
  },
}));

vi.mock('@/app/components/allow-logged-in-user-only-guard', () => ({
  AllowOnlyLoggedInUserOnlyGuard: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
}));

vi.mock('@/components/providers/socket-provider', () => ({
  SocketProvider: ({ children }: React.PropsWithChildren) => <>{children}</>,
  emitInProject: ({ send }: { send: () => void }) => send(),
  dropHeldEmits: () => undefined,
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
  AppSidebar: ({ mode }: { mode: string }) => {
    sidebarModes.push(mode);
    return <nav aria-label="App sidebar" />;
  },
}));

vi.mock('@/hooks/authorization-hooks', () => ({
  useIsPlatformAdmin: () => admin.value,
}));

vi.mock('@/components/ui/sidebar-shadcn', () => ({
  SidebarInset: ({ children }: React.PropsWithChildren) => <>{children}</>,
}));

vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: false } }),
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

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { plan: { chatEnabled: chat.on } },
    }),
  },
}));

vi.mock('@/app/components/shell/assistant-column', () => ({
  AssistantColumn: () => {
    if (chat.crash) throw new Error('assistant crashed');
    return <aside aria-label="Assistant" />;
  },
  AssistantSheet: () => null,
  AssistantFab: () => null,
  useAssistantShortcut: () => undefined,
}));

vi.mock('@/app/components/shell/shell-header', () => ({
  ShellHeader: () => null,
}));

vi.mock('@/app/components/shell/phone-tab-bar', () => ({
  PhoneTabBar: () => null,
}));

vi.mock('@/app/components/shell/right-column', () => ({
  useAssistantInSharedColumn: () => false,
}));

vi.mock('@/features/assistant/use-assistant-available', () => ({
  useAssistantAvailable: () => chat.on,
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

describe('AppShellRoute on a template link', () => {
  beforeEach(() => {
    pageRenders.count = 0;
    template.set({ data: undefined, isPending: true });
  });

  afterEach(cleanup);

  it('waits for the template before showing anything', () => {
    renderAt('/templates/t1');

    expect(screen.queryByText('Template page')).toBeNull();
    expect(
      screen.queryByRole('navigation', { name: 'App sidebar' }),
    ).toBeNull();
  });

  it('shows a shared template without the app shell, mounting the page once', () => {
    renderAt('/templates/t1');
    act(() =>
      template.set({ data: { type: TemplateType.SHARED }, isPending: false }),
    );

    expect(screen.getByText('Template page')).toBeTruthy();
    expect(
      screen.queryByRole('navigation', { name: 'App sidebar' }),
    ).toBeNull();
    expect(pageRenders.count).toBe(1);
  });

  it('shows a platform template inside the app shell, mounting the page once', () => {
    renderAt('/templates/t1');
    act(() =>
      template.set({ data: { type: TemplateType.CUSTOM }, isPending: false }),
    );

    expect(screen.getByText('Template page')).toBeTruthy();
    expect(
      screen.getByRole('navigation', { name: 'App sidebar' }),
    ).toBeTruthy();
    expect(pageRenders.count).toBe(1);
  });
});

describe('AppShellRoute with the Assistant', () => {
  beforeEach(() => {
    useAssistantPanel.setState({ open: true });
  });

  afterEach(cleanup);

  it('docks the Assistant beside the page when it is on and open', () => {
    chat.on = true;
    renderAt('/');

    expect(screen.getByText('Home')).toBeTruthy();
    expect(
      screen.getByRole('complementary', { name: 'Assistant' }),
    ).toBeTruthy();
  });

  it('offers a retry when the Assistant crashes', () => {
    chat.on = true;
    chat.crash = true;
    const quiet = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    renderAt('/');

    expect(screen.getByRole('alert')).toBeTruthy();
    chat.crash = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      screen.getByRole('complementary', { name: 'Assistant' }),
    ).toBeTruthy();
    quiet.mockRestore();
  });

  it('shows no Assistant when AI is off', () => {
    chat.on = false;
    renderAt('/');

    expect(screen.getByText('Home')).toBeTruthy();
    expect(
      screen.queryByRole('complementary', { name: 'Assistant' }),
    ).toBeNull();
  });
});

describe('AppShellRoute on an admin page', () => {
  beforeEach(() => {
    sidebarModes.length = 0;
  });

  afterEach(cleanup);

  it('never shows the admin shell to a member', () => {
    admin.value = false;
    renderAt('/platform/projects');

    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.queryByText('Admin page')).toBeNull();
    expect(sidebarModes).not.toContain('platform');
  });

  it('shows the admin shell to an admin', () => {
    admin.value = true;
    renderAt('/platform/projects');

    expect(screen.getByText('Admin page')).toBeTruthy();
    expect(sidebarModes).toContain('platform');
  });
});

function TemplatePage() {
  React.useEffect(() => {
    pageRenders.count += 1;
  }, []);
  return <p>Template page</p>;
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: <AppShellRoute />,
        children: [
          {
            path: '/templates/:templateId',
            handle: shellHandles.templateDetails,
            element: <TemplatePage />,
          },
          {
            path: '/platform/projects',
            handle: shellHandles.platform,
            element: <p>Admin page</p>,
          },
          { path: '/', handle: shellHandles.project, element: <p>Home</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

type TemplateQuery = { data: { type: string } | undefined; isPending: boolean };
