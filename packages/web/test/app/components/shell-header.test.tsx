// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ShellHeader,
  useShellHeaderShown,
} from '@/app/components/shell-header';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { RouteHandle, shellHandles } from '@/lib/shell-handle';

const state = vi.hoisted(() => ({
  chatOn: true,
  community: true,
  waiting: false,
  gateId: 'gate-1' as string | null,
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: state.community }) },
}));
vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatOn: () => state.chatOn,
}));
vi.mock('@/features/workspace/lib/use-chat-waiting', () => ({
  useChatWaiting: () => state.waiting,
  useWaitingGateId: () => state.gateId,
}));
vi.mock('@/features/chat/lib/use-conversation-title', () => ({
  useConversationTitle: () => ({ title: null, loading: false }),
}));
vi.mock('@/features/projects', () => ({
  ApProjectDisplay: ({ title }: { title: string }) => <span>{title}</span>,
  getProjectName: (project: { displayName: string }) => project.displayName,
  projectCollectionUtils: {
    useCurrentProjectOrNull: () => ({
      project: { displayName: 'Northwind', type: 'TEAM' },
    }),
  },
}));

const runs: RouteHandle = { ...shellHandles.project, crumb: () => 'Runs' };
const users: RouteHandle = { ...shellHandles.platform, crumb: () => 'Users' };
const account: RouteHandle = {
  ...shellHandles.project,
  crumb: () => 'Account Settings',
};

describe('ShellHeader', () => {
  beforeAll(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  beforeEach(() => {
    state.chatOn = true;
    state.community = true;
    state.waiting = false;
    state.gateId = 'gate-1';
    document.title = 'Runs | Activepieces';
    sessionStorage.clear();
    useChatPanel.setState({ open: false, conversationId: 'conv-1' });
  });

  it.each([
    ['a project page', '/projects/p1/runs', runs, 'Northwind / Runs'],
    ['an admin page', '/platform/users', users, 'Platform Admin / Users'],
    [
      'a page outside a project',
      '/account-settings',
      account,
      'Account Settings',
    ],
    ['the chat page', '/chat', shellHandles.chat, 'Chat'],
  ])('shows the trail on %s', (_, path, handle, trail) => {
    renderAt(path, handle);
    const crumbs = within(screen.getByRole('navigation'))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(crumbs.join(' / ')).toBe(trail);
  });

  it('opens the docs page for the current page in a new tab', () => {
    renderAt('/projects/p1/runs', runs);
    expect(screen.getByRole('link', { name: 'Docs' })).toMatchObject({
      href: 'https://activepieces.com/docs/flows/debugging-runs',
      target: '_blank',
    });
  });

  it('hides Docs when the platform hides community links', () => {
    state.community = false;
    renderAt('/projects/p1/runs', runs);
    expect(screen.queryByRole('link', { name: 'Docs' })).toBeNull();
  });

  it.each([
    [
      'the builder',
      '/projects/p1/flows/f1',
      shellHandles.automationEditor,
      'Automations',
      '/projects/p1/automations',
    ],
    [
      'a run',
      '/projects/p1/runs/r1',
      shellHandles.runDetails,
      'Runs',
      '/projects/p1/runs',
    ],
  ])('shows where %s lives, as links', (_, path, handle, section, href) => {
    renderAt(path, handle);
    const nav = screen.getByRole('navigation');
    const crumbs = within(nav)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(crumbs).toEqual(['Northwind', section]);
    expect(within(nav).getByRole('link', { name: section })).toMatchObject({
      pathname: href,
    });
  });

  it.each([
    ['chat is on', { chatOn: true, community: false }, true],
    ['community links are on', { chatOn: false, community: true }, true],
    ['neither is on', { chatOn: false, community: false }, false],
  ])('shows the header off a project page only when %s', (_, flags, shown) => {
    Object.assign(state, flags);
    const { result } = renderHook(
      () => useShellHeaderShown(shellHandles.project),
      {
        wrapper: ({ children }) => (
          <MemoryRouter initialEntries={['/account-settings']}>
            {children}
          </MemoryRouter>
        ),
      },
    );
    expect(result.current).toBe(shown);
  });

  it('opens and closes the chat', () => {
    renderAt('/projects/p1/runs', runs);
    const askAi = screen.getByRole('button', { name: 'Ask AI' });
    fireEvent.click(askAi);
    expect(useChatPanel.getState().open).toBe(true);
    expect(screen.getByRole('button', { expanded: true })).toBe(askAi);
    fireEvent.click(askAi);
    expect(useChatPanel.getState().open).toBe(false);
  });

  it('marks the button and the tab while the chat waits, until it opens', () => {
    state.waiting = true;
    renderAt('/projects/p1/runs', runs);
    const askAi = screen.getByRole('button', {
      name: 'Ask AI, your chat is waiting for you',
    });
    expect(askAi.dataset.waiting).toBe('new');
    expect(askAi.querySelectorAll('svg path')).toHaveLength(4);
    expect(document.title).toBe('● Runs | Activepieces');

    act(() => useChatPanel.setState({ open: true }));

    expect(screen.getByRole('button', { name: 'Ask AI' })).toBe(askAi);
    expect(askAi.dataset.waiting).toBeUndefined();
    expect(document.title).toBe('Runs | Activepieces');

    act(() => useChatPanel.setState({ open: false }));

    expect(askAi.dataset.waiting).toBe('new');
  });

  it('keeps the tooltip shut when focus comes back on its own', () => {
    renderAt('/projects/p1/runs', runs);
    const askAi = screen.getByRole('button', { name: 'Ask AI' });

    act(() => askAi.focus());
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.keyUp(askAi, { key: 'Tab' });
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });

  it('waits for the gate id before it can mark a glow as played', () => {
    state.waiting = true;
    state.gateId = null;
    const { rerender } = renderAt('/projects/p1/runs', runs);
    expect(screen.getByRole('button').dataset.waiting).toBe('seen');

    state.gateId = 'gate-1';
    rerender(header('/projects/p1/runs', { ...runs }));
    expect(screen.getByRole('button').dataset.waiting).toBe('new');
  });

  it('glows once per gate, even after the header remounts', () => {
    state.waiting = true;
    const { unmount } = renderAt('/projects/p1/runs', runs);
    fireEvent(
      screen.getByRole('button'),
      Object.assign(new Event('animationend', { bubbles: true }), {
        animationName: 'ask-ai-glow',
      }),
    );
    unmount();

    renderAt('/platform/users', users);

    expect(screen.getByRole('button').dataset.waiting).toBe('seen');
  });
});

function renderAt(path: string, handle: RouteHandle) {
  return render(header(path, handle));
}

function header(path: string, handle: RouteHandle) {
  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/projects/:projectId/*"
            element={<ShellHeader handle={handle} tight={false} />}
          />
          <Route
            path="*"
            element={<ShellHeader handle={handle} tight={false} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const queryClient = new QueryClient();
