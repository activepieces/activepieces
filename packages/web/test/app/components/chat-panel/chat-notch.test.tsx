/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, testing-library/no-node-access, jest-dom/prefer-in-document, jest-dom/prefer-focus, jest-dom/prefer-to-have-attribute, jest-dom/prefer-to-have-text-content, jest-dom/prefer-enabled-disabled, jest-dom/prefer-checked, jest-dom/prefer-to-have-value -- this vitest setup has no jest-dom matchers and no auto cleanup */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatNotch } from '@/app/components/chat-panel/chat-notch';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/lib/shell-handle', () => ({
  useShellHandle: () => ({ shell: 'project' }),
  CHAT_ALLOWED: { project: true, builder: true, platform: false },
}));

vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatEnabled: () => true,
  useChatOn: () => true,
}));

vi.mock('@/app/components/chat-panel/chat-chrome', () => ({
  ChatChrome: () => null,
}));

describe('ChatNotch', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    useChatPanel.setState({ open: false, mode: 'left', gateOpen: false });
  });

  afterEach(cleanup);

  it('stays hidden while nothing waits for an answer', () => {
    renderNotch();

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens the dock when the chat waits for an answer', () => {
    useChatPanel.setState({ gateOpen: true });
    renderNotch();

    fireEvent.click(screen.getByRole('button', { name: WAITING }));

    expect(useChatPanel.getState().open).toBe(true);
  });

  it('steps out of the way while the dock is open', () => {
    useChatPanel.setState({ gateOpen: true });
    renderNotch();

    act(() => useChatPanel.getState().setOpen(true));

    expect(screen.queryByRole('button', { name: WAITING })).toBeNull();
  });

  it('comes back when the dock closes', () => {
    useChatPanel.setState({ open: true, mode: 'right', gateOpen: true });
    renderNotch();

    act(() => useChatPanel.getState().setOpen(false));

    expect(
      screen.getByRole('button', { name: WAITING }).getAttribute('tabindex'),
    ).toBe('0');
  });
});

function renderNotch() {
  render(
    <MemoryRouter>
      <ChatNotch />
    </MemoryRouter>,
  );
}

const WAITING = 'Chat is waiting for your answer';
