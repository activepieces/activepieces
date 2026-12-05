/**
 * @vitest-environment jsdom
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Info } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatInput } from '@/app/routes/chat-with-ai/components/chat-input';
import { NoteStrip } from '@/features/chat/components/note-strip';
import { adminPageDismissal } from '@/features/chat/lib/admin-page-dismissal';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { chatLayoutUtils } from '@/features/workspace/lib/chat-layout';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';

const voice = vi.hoisted(() => ({
  isRecording: false,
  cancelRecording: vi.fn(),
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/chat/lib/use-voice-input', () => ({
  useVoiceInput: () => ({
    isRecording: voice.isRecording,
    isSupported: true,
    startRecording: vi.fn(),
    stopRecording: vi.fn(),
    cancelRecording: voice.cancelRecording,
  }),
}));

describe('ChatInput queue', () => {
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
    voice.isRecording = false;
    voice.cancelRecording.mockReset();
  });

  afterEach(() => {
    adminPageDismissal.reset();
    cleanup();
    vi.unstubAllGlobals();
  });

  it('does not send a message queued in one chat into the chat switched to', async () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Follow up for A');

    view.rerender(input({ isStreaming: false, chatSession: 2, onSend }));

    expect(onSend).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByText('Follow up for A')).toBeNull(),
    );
  });

  it('sends the queued message once when the reply ends', () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Then do this');

    view.rerender(input({ isStreaming: false, chatSession: 1, onSend }));
    view.rerender(input({ isStreaming: false, chatSession: 1, onSend }));

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith(
      'Then do this',
      undefined,
      expect.objectContaining({ pageContext: null }),
    );
  });

  it('sends the platform admin page when the admin page chip is kept', () => {
    window.history.pushState({}, '', '/platform/users');
    const onSend = vi.fn();
    const path = '/platform/users';
    const view = renderInput({
      isStreaming: true,
      chatSession: 1,
      onSend,
      path,
    });
    queueMessage('Who is an admin?');

    view.rerender(input({ isStreaming: false, chatSession: 1, onSend, path }));
    window.history.pushState({}, '', '/');

    expect(onSend).toHaveBeenCalledWith('Who is an admin?', undefined, {
      pageContext: {
        kind: 'platform-admin',
        doc: 'admin-guide/guides/permissions',
      },
    });
  });

  it('puts the text back in the composer on Cancel', () => {
    const onSend = vi.fn();
    renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Never mind');

    fireEvent.click(
      screen.getByRole('button', { name: 'Cancel queued message' }),
    );

    expect(composer().value).toBe('Never mind');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('moves the queued text back with a reason when a card asks for an answer', async () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Use the sales sheet');

    view.rerender(
      input({
        isStreaming: false,
        replying: true,
        holdQueued: true,
        chatSession: 1,
        onSend,
      }),
    );

    expect(composer().value).toBe('Use the sales sheet');
    expect(
      await screen.findByText(
        'Moved back because the AI is waiting for your answer.',
      ),
    ).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not show the moved-back note again for a later card with nothing queued', async () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Use the sales sheet');
    const held = input({
      isStreaming: false,
      replying: true,
      holdQueued: true,
      chatSession: 1,
      onSend,
    });
    const free = input({
      isStreaming: false,
      replying: true,
      holdQueued: false,
      chatSession: 1,
      onSend,
    });

    const strip = () => screen.getByRole('status');

    view.rerender(held);
    await waitFor(() => expect(strip().textContent).not.toBe(''));
    view.rerender(free);
    await waitFor(() => expect(strip().textContent).toBe(''));
    view.rerender(held);

    expect(strip().textContent).toBe('');
  });

  it('shows the moved-back note over the ask strip until the user types', async () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Use the sales sheet');

    view.rerender(
      input({
        isStreaming: false,
        replying: true,
        holdQueued: true,
        chatSession: 1,
        onSend,
        note: <NoteStrip icon={Info}>Choose below, or reply</NoteStrip>,
      }),
    );

    const strip = screen.getByRole('status');
    await waitFor(() => expect(strip.textContent).toContain('Moved back'));
    expect(strip.textContent).not.toContain('Choose below');

    fireEvent.change(composer(), { target: { value: 'Use the sales sheet!' } });

    await waitFor(() => expect(strip.textContent).toContain('Choose below'));
  });

  it('keeps the blocked Send focusable and does not send', () => {
    const onSend = vi.fn();
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend,
      sendBlockedReason: 'Pick another model to continue',
    });
    fireEvent.change(composer(), { target: { value: 'Hello' } });
    const send = screen.getByLabelText('Send message');

    fireEvent.click(send);

    expect(send.matches('[aria-disabled="true"]')).toBe(true);
    expect(send).toHaveProperty('disabled', false);
    expect(onSend).not.toHaveBeenCalled();
  });

  it('says a message is already waiting when Enter is pressed again', () => {
    const onSend = vi.fn();
    renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('First');
    fireEvent.change(composer(), { target: { value: 'Second' } });
    fireEvent.keyDown(composer(), { key: 'Enter' });

    expect(
      screen.getByText(
        'One message is already waiting. Cancel it to change it.',
      ),
    ).toBeTruthy();
    expect(composer().value).toBe('Second');
  });

  it('carries the queued text into the new chat composer on New chat', () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Keep me');

    act(() => chatPanelUtils.createStore().getState().newChat());
    view.unmount();
    renderInput({ isStreaming: false, chatSession: 0, onSend });

    expect(composer().value).toBe('Keep me');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('puts the queued text back when sending is blocked as the reply ends', () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Then do this');

    view.rerender(
      input({
        isStreaming: false,
        chatSession: 1,
        onSend,
        sendBlockedReason: 'Pick another model to continue',
      }),
    );

    expect(onSend).not.toHaveBeenCalled();
    expect(composer().value).toBe('Then do this');
  });

  it('keeps the other file when two files share a name and one is removed', async () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    fireEvent.drop(composer(), {
      dataTransfer: {
        files: [
          new File(['a'], 'leads.csv', { type: 'text/csv' }),
          new File(['b'], 'leads.csv', { type: 'text/csv' }),
        ],
      },
    });
    expect(screen.getAllByText('leads.csv')).toHaveLength(2);

    fireEvent.click(screen.getAllByLabelText('Remove file')[0]);

    await waitFor(() =>
      expect(screen.getAllByText('leads.csv')).toHaveLength(1),
    );
  });

  it('names the admin page in a chip and drops it once it is removed', async () => {
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(),
      path: '/platform/users',
    });
    expect(screen.getByText('Users')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Remove page'));

    await waitFor(() => expect(screen.queryByText('Users')).toBeNull());
    expect(screen.queryByLabelText('Remove page')).toBeNull();
  });

  it('keeps a removed admin page removed across its sub pages and while others are removed', () => {
    const show = (path: string) => {
      cleanup();
      renderInput({
        isStreaming: false,
        chatSession: 1,
        onSend: vi.fn(),
        path,
      });
    };

    show('/platform/ai/tiers');
    fireEvent.click(screen.getByLabelText('Remove page'));
    show('/platform/ai/usage');
    expect(screen.queryByLabelText('Remove page')).toBeNull();

    show('/platform/users');
    expect(screen.getByLabelText('Remove page')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Remove page'));

    show('/platform/ai/tiers');
    expect(screen.queryByLabelText('Remove page')).toBeNull();
    show('/platform/health');
    expect(screen.getByLabelText('Remove page')).toBeTruthy();
  });

  it('shows no admin chip on an admin page the AI cannot read', () => {
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(),
      path: '/platform/analytics',
    });

    expect(screen.queryByLabelText('Remove page')).toBeNull();
  });

  it('shows no admin chip on a project page', () => {
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(),
      path: '/projects/p1/flows',
    });

    expect(screen.queryByLabelText('Remove page')).toBeNull();
  });

  it('turns Send off while listening even with text typed', () => {
    const onSend = vi.fn();
    const view = renderInput({ isStreaming: false, chatSession: 1, onSend });
    fireEvent.change(composer(), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(onSend).toHaveBeenCalledTimes(1);

    fireEvent.change(composer(), { target: { value: 'Hello again' } });
    voice.isRecording = true;
    view.rerender(input({ isStreaming: false, chatSession: 1, onSend }));
    fireEvent.click(screen.getByLabelText('Send message'));

    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('claims Escape while recording so it does not also stop the reply', () => {
    voice.isRecording = true;
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });

    document.body.dispatchEvent(event);

    expect(voice.cancelRecording).toHaveBeenCalledTimes(1);
    expect(chatDom.escapeFree(event)).toBe(false);
  });
});

function input({
  isStreaming,
  replying,
  holdQueued,
  chatSession,
  onSend,
  sendBlockedReason,
  note,
  path = '/',
}: {
  isStreaming: boolean;
  replying?: boolean;
  holdQueued?: boolean;
  chatSession: number;
  onSend: (text: string, files?: File[], options?: unknown) => void;
  sendBlockedReason?: string;
  note?: React.ReactNode;
  path?: string;
}) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <div id={chatLayoutUtils.PANEL_ID}>
        <ChatInput
          isStreaming={isStreaming}
          replying={replying ?? isStreaming}
          holdQueued={holdQueued}
          chatSession={chatSession}
          onSend={onSend}
          onStop={vi.fn()}
          placeholder="Reply…"
          sendBlockedReason={sendBlockedReason}
          note={note}
        />
      </div>
    </MemoryRouter>
  );
}

function renderInput(props: Parameters<typeof input>[0]) {
  return render(input(props));
}

function composer(): HTMLTextAreaElement {
  const textarea = document.querySelector('textarea');
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error('composer not rendered');
  }
  return textarea;
}

function queueMessage(text: string) {
  fireEvent.change(composer(), { target: { value: text } });
  fireEvent.keyDown(composer(), { key: 'Enter' });
}
