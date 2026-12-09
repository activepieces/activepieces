/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-focus, jest-dom/prefer-to-have-text-content, testing-library/no-manual-cleanup, testing-library/no-node-access -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatBottomBar } from '@/app/routes/chat-with-ai/components/chat-bottom-bar';

const store = vi.hoisted(() => ({
  tool: null as unknown,
  hasForm: false,
  rejectGate: vi.fn(),
  approveGate: vi.fn(),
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
    hasActiveForm: () => store.hasForm,
  },
}));

vi.mock('@/features/chat/lib/chat-store-context', () => ({
  useChatStoreContext: (selector: (state: unknown) => unknown) =>
    selector({
      approveGate: store.approveGate,
      rejectGate: store.rejectGate,
      dismissForm: () => {
        store.hasForm = false;
      },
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
    store.hasForm = false;
    store.rejectGate.mockReset();
    store.approveGate.mockReset();
    store.rejectGate.mockImplementation(() => {
      store.tool = null;
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('names what was skipped and focuses the composer from Skip', () => {
    renderBar();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(store.rejectGate).toHaveBeenCalledWith('gate-1');
    expect(screen.getByRole('status').textContent).toContain(
      'Skipped the questions',
    );
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('answers the open question with the typed reply', () => {
    const onSend = vi.fn(async () => true);
    renderBar({ onSend });

    const composer = screen.getByPlaceholderText('Or type a reply…');
    fireEvent.change(composer, { target: { value: 'Fastmail' } });
    fireEvent.keyDown(composer, { key: 'Enter' });

    expect(store.approveGate).toHaveBeenCalledWith('gate-1', {
      answers: '- **Which inbox?** Fastmail',
    });
    expect(onSend).not.toHaveBeenCalled();
    expect(store.rejectGate).not.toHaveBeenCalled();
  });

  it('asks to answer in the composer placeholder, with no strip above it', () => {
    renderBar();

    expect(screen.getAllByRole('button', { name: 'Skip' })).toHaveLength(1);
    expect(screen.getByPlaceholderText('Or type a reply…').tagName).toBe(
      'TEXTAREA',
    );
  });

  it('keeps a second skip visible for its own full time', () => {
    vi.useFakeTimers();
    try {
      renderBar();
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      vi.advanceTimersByTime(2000);
      store.tool = {
        type: 'tool-ap_show_questions',
        state: 'input-available',
        toolCallId: 'gate-2',
        input: {},
      };
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: 'x' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
      vi.advanceTimersByTime(1000);

      expect(screen.getByRole('status').textContent).toContain('Skipped');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not call a typed reply to the questions form a skip', () => {
    store.tool = null;
    store.hasForm = true;
    renderBar({ isStreaming: false });

    const textarea = document.querySelector('textarea')!;
    fireEvent.change(textarea, { target: { value: 'Use Gmail' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(store.hasForm).toBe(false);
    expect(screen.getByRole('status').textContent).not.toContain('Skipped');
  });
});

function renderBar({
  isStreaming = true,
  onSend = vi.fn(async () => true),
}: {
  isStreaming?: boolean;
  onSend?: () => Promise<boolean>;
} = {}) {
  return render(
    <MemoryRouter>
      <ChatBottomBar
        isStreaming={isStreaming}
        onSend={onSend}
        onStop={vi.fn()}
        lastAssistantMessage={undefined}
        lastMessageId="m1"
      />
    </MemoryRouter>,
  );
}
