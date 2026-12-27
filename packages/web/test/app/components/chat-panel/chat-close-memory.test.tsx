/**
 * @vitest-environment jsdom
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatPanel } from '@/app/components/chat-panel/chat-window';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { authenticationSession } from '@/lib/authentication-session';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/lib/shell-handle', () => ({
  useShellHandle: () => ({ shell: 'project', chat: undefined }),
}));

vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatEnabled: () => true,
  useChatOn: () => true,
}));

vi.mock('@/app/components/chat-panel/follow-along-controller', () => ({
  FollowAlongController: () => null,
}));

vi.mock('@/app/query-client', () => ({
  queryClient: { ensureQueryData: async () => ({}) },
}));

vi.mock('@/features/agents/ai-model/hooks', () => ({
  aiModelUtils: { modelOptionsQuery: () => ({}), hasAnyModel: () => true },
}));

vi.mock('@/app/components/chat-panel/chat-chrome', () => ({
  ChatChrome: () => (
    <button
      type="button"
      onClick={() => useChatPanel.getState().setOpen(false)}
    >
      Close chat
    </button>
  ),
}));

describe('closing an auto-opened chat from inside the panel', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.innerWidth = 2400;
    vi.spyOn(authenticationSession, 'getToken').mockReturnValue('token');
    vi.spyOn(authenticationSession, 'getPlatformId').mockReturnValue('p1');
    vi.spyOn(authenticationSession, 'getCurrentUserId').mockReturnValue(
      'alice',
    );
    useChatPanel.setState({ open: false, byDefault: false });
  });

  it('remembers closes by click and by keyboard, then stays closed everywhere', async () => {
    const router = createMemoryRouter([{ path: '*', element: <ChatPanel /> }], {
      initialEntries: ['/projects/p1/automations'],
    });
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(useChatPanel.getState().byDefault).toBe(true));
    const byClick = await screen.findByRole('button', { name: 'Close chat' });
    fireEvent.pointerDown(byClick);
    fireEvent.click(byClick);
    expect(useChatPanel.getState().open).toBe(false);

    await act(() => router.navigate('/agents'));
    await waitFor(() => expect(useChatPanel.getState().open).toBe(true));
    const byKey = screen.getByRole('button', { name: 'Close chat' });
    fireEvent.keyDown(byKey, { key: 'Enter' });
    fireEvent.click(byKey);
    expect(useChatPanel.getState().open).toBe(false);

    expect(
      JSON.parse(localStorage.getItem('chat:closed-in:p1:alice') ?? '{}'),
    ).toEqual({ closedIn: ['flows', 'agents'] });

    await act(() => router.navigate('/projects/p1/connections'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(useChatPanel.getState().open).toBe(false);
  });
});
