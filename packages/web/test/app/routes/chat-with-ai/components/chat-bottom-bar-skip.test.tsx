/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatBottomBar } from '@/app/routes/chat-with-ai/components/chat-bottom-bar';

const store = vi.hoisted(() => ({
  tool: null as unknown,
  rejectGate: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace('{name}', values?.name ?? ''),
}));

vi.mock('@/features/chat/lib/chat-store', () => ({
  chatStoreSelectors: {
    pendingActionPreview: () => null,
    activeDisplayTool: () => store.tool,
    activeQuestions: () => [
      {
        type: 'choice',
        question: 'Which inbox?',
        options: [{ label: 'Gmail' }, { label: 'Outlook' }],
      },
    ],
    hasActiveForm: () => false,
  },
}));

vi.mock('@/features/chat/lib/chat-store-context', () => ({
  useChatStoreContext: (selector: (state: unknown) => unknown) =>
    selector({
      approveGate: vi.fn(),
      rejectGate: store.rejectGate,
      dismissForm: vi.fn(),
    }),
}));

describe('ChatBottomBar skip', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    store.tool = {
      type: 'tool-ap_show_questions',
      state: 'input-available',
      toolCallId: 'gate-1',
      input: {},
    };
    store.rejectGate.mockReset();
    store.rejectGate.mockImplementation(() => {
      store.tool = null;
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    [
      'the strip Skip',
      () => screen.getAllByRole('button', { name: 'Skip' }).at(-1),
    ],
    [
      'the in-card Skip',
      () => screen.getAllByRole('button', { name: 'Skip' })[0],
    ],
    [
      'the card close button',
      () => screen.getByRole('button', { name: 'Dismiss' }),
    ],
  ])(
    'names what was skipped and focuses the composer from %s',
    (_name, find) => {
      renderBar();

      const button = find();
      if (!button) throw new Error('skip control not found');
      fireEvent.click(button);

      expect(store.rejectGate).toHaveBeenCalledWith('gate-1');
      expect(screen.getByRole('status').textContent).toContain(
        'Skipped the questions',
      );
      expect(document.activeElement).toBe(document.querySelector('textarea'));
    },
  );

  it('keeps a second skip visible for its own full time', () => {
    vi.useFakeTimers();
    try {
      renderBar();
      fireEvent.click(screen.getAllByRole('button', { name: 'Skip' }).at(-1)!);
      vi.advanceTimersByTime(2000);
      store.tool = {
        type: 'tool-ap_show_questions',
        state: 'input-available',
        toolCallId: 'gate-2',
        input: {},
      };
      fireEvent.change(document.querySelector('textarea')!, {
        target: { value: 'x' },
      });
      fireEvent.click(screen.getAllByRole('button', { name: 'Skip' }).at(-1)!);
      vi.advanceTimersByTime(1000);

      expect(screen.getByRole('status').textContent).toContain('Skipped');
    } finally {
      vi.useRealTimers();
    }
  });
});

function renderBar() {
  return render(
    <MemoryRouter>
      <ChatBottomBar
        isStreaming
        onSend={vi.fn()}
        onStop={vi.fn()}
        lastAssistantMessage={undefined}
        lastMessageId="m1"
      />
    </MemoryRouter>,
  );
}
