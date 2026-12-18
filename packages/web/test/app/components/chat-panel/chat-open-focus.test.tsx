/**
 * @vitest-environment jsdom
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatPanel } from '@/app/components/chat-panel/chat-window';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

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
  aiModelUtils: { modelOptionsQuery: () => ({}), hasAnyModel: () => false },
}));

vi.mock('@/app/components/chat-panel/chat-chrome', () => ({
  ChatChrome: function HiddenFirstChrome() {
    const [placed, setPlaced] = useState(false);
    useEffect(() => {
      const timer = setTimeout(() => setPlaced(true), 20);
      return () => clearTimeout(timer);
    }, []);
    return (
      <div className={placed ? undefined : 'invisible'}>
        <textarea aria-label="Composer" />
      </div>
    );
  },
}));

const nativeFocus = HTMLElement.prototype.focus;

describe('opening the chat', () => {
  beforeEach(() => {
    useChatPanel.setState({ open: false, byDefault: false });
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      if (this.matches('.invisible *')) return;
      nativeFocus.call(this, options);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('focuses the composer once a card that was still being placed shows', async () => {
    const router = createMemoryRouter([{ path: '*', element: <ChatPanel /> }], {
      initialEntries: ['/projects/p1/automations'],
    });
    render(<RouterProvider router={router} />);

    act(() => useChatPanel.getState().setOpen(true));

    await waitFor(() =>
      expect(screen.getByLabelText('Composer') === document.activeElement).toBe(
        true,
      ),
    );
  });
});
