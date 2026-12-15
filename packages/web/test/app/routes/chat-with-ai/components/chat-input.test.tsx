/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute, jest-dom/prefer-to-have-text-content, jest-dom/prefer-enabled-disabled -- this vitest setup has no jest-dom matchers and no auto cleanup */
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { Info } from 'lucide-react';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';

import {
  ChatInput,
  ComposerHandle,
} from '@/app/routes/chat-with-ai/components/chat-input';
import { NoteStrip } from '@/features/chat/components/note-strip';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { useOpenBuilder } from '@/features/chat/lib/page-context';
import { pageDismissal } from '@/features/chat/lib/page-dismissal';
import { chatLayoutUtils } from '@/features/workspace/lib/chat-layout';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';

import { trackTestRoutes } from '../../../../features/chat/lib/test-routes';

const voice = vi.hoisted(() => ({
  isRecording: false,
  cancelRecording: vi.fn(),
}));

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name])),
}));

const toast = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast }));

trackTestRoutes();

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
    pageDismissal.reset();
    cleanup();
    vi.unstubAllGlobals();
  });

  it('does not send a message queued in one chat into the chat switched to', async () => {
    const onSend = vi.fn(async () => true);
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Follow up for A');

    view.rerender(input({ isStreaming: false, chatSession: 2, onSend }));

    expect(onSend).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByText('Follow up for A')).toBeNull(),
    );
  });

  it('sends the queued message once when the reply ends', () => {
    const onSend = vi.fn(async () => true);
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
    const onSend = vi.fn(async () => true);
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
    const onSend = vi.fn(async () => true);
    renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Never mind');

    fireEvent.click(
      screen.getByRole('button', { name: 'Cancel queued message' }),
    );

    expect(composer().value).toBe('Never mind');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('moves the queued text back with a reason when a card asks for an answer', async () => {
    const onSend = vi.fn(async () => true);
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
    const onSend = vi.fn(async () => true);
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
    const onSend = vi.fn(async () => true);
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Use the sales sheet');

    view.rerender(
      input({
        isStreaming: false,
        replying: true,
        holdQueued: true,
        chatSession: 1,
        onSend,
        note: <NoteStrip icon={Info}>Answer above, or reply</NoteStrip>,
      }),
    );

    const strip = screen.getByRole('status');
    await waitFor(() => expect(strip.textContent).toContain('Moved back'));
    expect(strip.textContent).not.toContain('Answer above');

    fireEvent.change(composer(), { target: { value: 'Use the sales sheet!' } });

    await waitFor(() => expect(strip.textContent).toContain('Answer above'));
  });

  it('keeps the blocked Send focusable and does not send', () => {
    const onSend = vi.fn(async () => true);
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
    const onSend = vi.fn(async () => true);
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
    const onSend = vi.fn(async () => true);
    const view = renderInput({ isStreaming: true, chatSession: 1, onSend });
    queueMessage('Keep me');

    act(() => chatPanelUtils.createStore().getState().newChat());
    view.unmount();
    renderInput({ isStreaming: false, chatSession: 0, onSend });

    expect(composer().value).toBe('Keep me');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('puts the queued text back when sending is blocked as the reply ends', () => {
    const onSend = vi.fn(async () => true);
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

  it('clears a failed draft left untouched once its retry is sent', async () => {
    const handle = createRef<ComposerHandle>();
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(async () => false),
      composerRef: handle,
    });
    dropFiles([new File(['a'], 'leads.csv', { type: 'text/csv' })]);
    queueMessage('Summarise this');
    await waitFor(() => expect(composer().value).toBe('Summarise this'));
    expect(screen.getByText('leads.csv')).toBeTruthy();

    act(() => handle.current?.dropFailedDraft());

    expect(composer().value).toBe('');
    await waitFor(() => expect(screen.queryByText('leads.csv')).toBeNull());
  });

  it('keeps edited text and new files but removes the retried files', async () => {
    const handle = createRef<ComposerHandle>();
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(async () => false),
      composerRef: handle,
    });
    dropFiles([new File(['a'], 'leads.csv', { type: 'text/csv' })]);
    queueMessage('Summarise this');
    await waitFor(() => expect(composer().value).toBe('Summarise this'));
    fireEvent.change(composer(), {
      target: { value: 'Summarise this briefly' },
    });
    dropFiles([new File(['b'], 'notes.txt', { type: 'text/plain' })]);

    act(() => handle.current?.dropFailedDraft());

    expect(composer().value).toBe('Summarise this briefly');
    await waitFor(() => expect(screen.queryByText('leads.csv')).toBeNull());
    expect(screen.getByText('notes.txt')).toBeTruthy();
  });

  it('keeps the other file when two files share a name and one is removed', async () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    fireEvent.drop(composer(), {
      dataTransfer: {
        files: [
          new File(['a'], 'leads.csv', { type: 'text/csv' }),
          new File(['b'], 'leads.csv', { type: 'text/csv' }),
        ],
        types: ['Files'],
      },
    });
    expect(screen.getAllByText('leads.csv')).toHaveLength(2);

    fireEvent.click(screen.getAllByLabelText('Remove file')[0]);

    await waitFor(() =>
      expect(screen.getAllByText('leads.csv')).toHaveLength(1),
    );
  });

  it('refuses a file chat cannot read and keeps the others', () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    toast.mockReset();
    fireEvent.drop(composer(), {
      dataTransfer: {
        files: [
          new File(['a'], 'archive.zip', { type: 'application/zip' }),
          new File(['b'], 'leads.csv', { type: 'text/csv' }),
        ],
        types: ['Files'],
      },
    });

    expect(screen.queryByText('archive.zip')).toBeNull();
    expect(screen.getByText('leads.csv')).toBeTruthy();
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('takes a Windows CSV and text files the browser gives no type', () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    toast.mockReset();
    dropFiles([
      new File(['a,b'], 'leads.csv', { type: 'application/vnd.ms-excel' }),
      new File(['# hi'], 'notes.md', { type: '' }),
      new File(['hi'], 'todo.txt', { type: '' }),
    ]);

    expect(screen.getByText('leads.csv')).toBeTruthy();
    expect(screen.getByText('notes.md')).toBeTruthy();
    expect(screen.getByText('todo.txt')).toBeTruthy();
    expect(toast).not.toHaveBeenCalled();
  });

  it('refuses SVG and HEIC in one toast that names both', () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    toast.mockReset();
    dropFiles([
      new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }),
      new File(['x'], 'photo.heic', { type: 'image/heic' }),
      new File(['x'], 'shot.png', { type: 'image/png' }),
    ]);

    expect(screen.queryByText('logo.svg')).toBeNull();
    expect(screen.queryByText('photo.heic')).toBeNull();
    expect(screen.getByText('shot.png')).toBeTruthy();
    expect(toast).toHaveBeenCalledTimes(1);
    const text = toastText();
    expect(text).toContain("2 files couldn't be added");
    expect(text).toContain('logo.svg');
    expect(text).toContain('photo.heic');
  });

  it('refuses a file over 10 MB and keeps the typed prompt', () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    toast.mockReset();
    fireEvent.change(composer(), { target: { value: 'Summarise this' } });
    const big = new File(['a'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 15 * 1024 * 1024 });
    dropFiles([big]);

    expect(screen.queryByText('big.pdf')).toBeNull();
    expect(toastText()).toContain("Couldn't add big.pdf");
    expect(toastText()).toContain('10 MB');
    expect(composer().value).toBe('Summarise this');
  });

  it('offers only files chat can read in the file picker', () => {
    renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
    // eslint-disable-next-line testing-library/no-node-access -- a file input has no role
    const picker = document.querySelector('input[type="file"]');

    expect(picker?.getAttribute('accept')).toContain('.md');
    expect(picker?.getAttribute('accept')).toContain('application/pdf');
  });

  it('puts the prompt and files back when the send fails', async () => {
    const onSend = vi.fn(async () => false);
    renderInput({ isStreaming: false, chatSession: 1, onSend });
    fireEvent.change(composer(), { target: { value: 'Summarise this' } });
    dropFiles([new File(['hi'], 'notes.txt', { type: 'text/plain' })]);

    fireEvent.click(screen.getByLabelText('Send message'));

    expect(onSend).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(composer().value).toBe('Summarise this'));
    expect(screen.getByText('notes.txt')).toBeTruthy();
  });

  it('clears the prompt when the send works', async () => {
    const onSend = vi.fn(async () => true);
    renderInput({ isStreaming: false, chatSession: 1, onSend });
    fireEvent.change(composer(), { target: { value: 'Summarise this' } });

    fireEvent.click(screen.getByLabelText('Send message'));
    await act(async () => undefined);

    expect(composer().value).toBe('');
  });

  it('scrolls a newly added file into view in the chip row', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.textContent);
    };
    try {
      renderInput({ isStreaming: false, chatSession: 1, onSend: vi.fn() });
      dropFiles([new File(['a'], 'first.csv', { type: 'text/csv' })]);
      dropFiles([new File(['b'], 'second.csv', { type: 'text/csv' })]);

      await waitFor(() =>
        expect(scrolled).toHaveBeenLastCalledWith(
          expect.stringContaining('second.csv'),
        ),
      );
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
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

  it('names a project page in a chip', () => {
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(),
      path: '/projects/p1/runs',
    });

    expect(screen.getByText('Runs')).toBeTruthy();
  });

  it('renames the run chip when the flow is renamed', () => {
    const store = createStore(() => ({
      flow: { id: 'f1' },
      flowVersion: { displayName: 'Lead intake' },
      selectedStep: null,
    }));
    renderHook(() => useOpenBuilder(store));
    renderInput({
      isStreaming: false,
      chatSession: 1,
      onSend: vi.fn(),
      path: '/projects/p1/runs/r1',
    });
    expect(screen.getByText('Lead intake')).toBeTruthy();

    act(() => store.setState({ flowVersion: { displayName: 'Lead routing' } }));

    expect(screen.getByText('Lead routing')).toBeTruthy();
  });

  it('keeps the chip on another run after it is removed on one run', () => {
    const show = (path: string) => {
      cleanup();
      renderInput({
        isStreaming: false,
        chatSession: 1,
        onSend: vi.fn(),
        path,
      });
    };

    show('/projects/p1/runs/r1');
    fireEvent.click(screen.getByLabelText('Remove page'));
    show('/projects/p1/runs/r1');
    expect(screen.queryByLabelText('Remove page')).toBeNull();

    show('/projects/p1/runs/r2');
    expect(screen.getByLabelText('Remove page')).toBeTruthy();
  });

  it('keeps the chip on the same page of another project after it is removed in one', () => {
    const show = (path: string) => {
      cleanup();
      renderInput({
        isStreaming: false,
        chatSession: 1,
        onSend: vi.fn(),
        path,
      });
    };

    show('/projects/p1/runs');
    fireEvent.click(screen.getByLabelText('Remove page'));
    show('/projects/p2/runs');

    expect(screen.getByLabelText('Remove page')).toBeTruthy();
  });

  it('turns Send off while listening even with text typed', () => {
    const onSend = vi.fn(async () => true);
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
  composerRef,
}: {
  isStreaming: boolean;
  replying?: boolean;
  holdQueued?: boolean;
  chatSession: number;
  onSend: (text: string, files?: File[], options?: unknown) => Promise<boolean>;
  sendBlockedReason?: string;
  note?: React.ReactNode;
  path?: string;
  composerRef?: React.Ref<ComposerHandle>;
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
          ref={composerRef}
        />
      </div>
    </MemoryRouter>
  );
}

function renderInput(props: Parameters<typeof input>[0]) {
  return render(input(props));
}

function composer(): HTMLTextAreaElement {
  const textarea = screen.getByRole('textbox');
  if (!(textarea instanceof HTMLTextAreaElement)) {
    throw new Error('composer not rendered');
  }
  return textarea;
}

function queueMessage(text: string) {
  fireEvent.change(composer(), { target: { value: text } });
  fireEvent.keyDown(composer(), { key: 'Enter' });
}

function dropFiles(files: File[]) {
  fireEvent.drop(composer(), {
    dataTransfer: { files, types: ['Files'] },
  });
}

function toastText(): string {
  const [title, options] = toast.mock.calls[0];
  const { container } = render(<>{options?.description}</>);
  return `${title} ${container.textContent}`;
}
