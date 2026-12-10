/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, jest-dom/prefer-in-document -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ComposerHandle } from '@/features/chat/components/chat-composer';
import { StartChatComposer } from '@/features/chat/components/start-chat-composer';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';

const chat = vi.hoisted(() => ({ on: true }));

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatOn: () => chat.on,
}));

vi.mock('@/features/chat/lib/use-voice-input', () => ({
  useVoiceInput: () => ({
    isRecording: false,
    isSupported: false,
    startRecording: vi.fn(),
    stopRecording: vi.fn(),
    cancelRecording: vi.fn(),
  }),
}));

describe('StartChatComposer', () => {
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
  });

  afterEach(() => {
    cleanup();
    chat.on = true;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts a chat with the typed prompt', () => {
    const startChatWith = vi
      .spyOn(chatPanelUtils, 'startChatWith')
      .mockImplementation(() => undefined);
    renderComposer({ toPrompt: (text) => `Build: ${text}` });

    fireEvent.change(composer(), { target: { value: 'leads to Slack' } });
    fireEvent.keyDown(composer(), { key: 'Enter' });

    expect(startChatWith).toHaveBeenCalledWith(
      expect.objectContaining({ prompt: 'Build: leads to Slack' }),
    );
  });

  it('lets a caller fill the composer, e.g. from a prefill chip', () => {
    const ref = createRef<ComposerHandle>();
    renderComposer({ ref });

    act(() => ref.current?.fill('Summarize my week'));

    expect(composer().value).toBe('Summarize my week');
  });

  it('renders nothing when chat is off', () => {
    chat.on = false;
    renderComposer({});

    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

function renderComposer(
  props: React.ComponentProps<typeof StartChatComposer>,
) {
  return render(
    <MemoryRouter>
      <StartChatComposer {...props} />
    </MemoryRouter>,
  );
}

function composer(): HTMLTextAreaElement {
  const textarea = screen.getByRole('textbox');
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error('composer not rendered');
  }
  return textarea;
}
