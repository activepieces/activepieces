/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatPanel } from '@/app/components/chat-panel/chat-window';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

const shell = vi.hoisted(() => ({ chat: undefined as 'full' | undefined }));
const dropped = vi.hoisted(() => ({ files: [] as File[] }));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/assistant/use-assistant-available', () => ({
  useAssistantAvailable: () => false,
}));

vi.mock('@/lib/shell-handle', () => ({
  useShellHandle: () => ({ shell: 'project', chat: shell.chat }),
}));

vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatEnabled: () => true,
  useChatOn: () => true,
}));

vi.mock('@/app/components/chat-panel/follow-along-controller', () => ({
  FollowAlongController: () => null,
}));

vi.mock('@/app/components/chat-panel/chat-chrome', async () => {
  const { FileUpload } = await import('@/components/prompt-kit/file-upload');
  const { useChatDropZone } = await import(
    '@/features/chat/lib/chat-drop-zone'
  );
  return {
    ChatChrome: () => {
      const zone = useChatDropZone();
      return (
        <>
          <div data-testid="chat-column">messages</div>
          <div data-testid="task-panel">tasks</div>
          {zone && (
            <FileUpload
              dropZone={zone}
              onFilesAdded={(files) => dropped.files.push(...files)}
            >
              {null}
            </FileUpload>
          )}
        </>
      );
    },
  };
});

describe('ChatPanel drop zone', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    dropped.files = [];
    useChatPanel.setState({ open: true, mode: 'left' });
  });

  afterEach(cleanup);

  it('attaches a file dropped on the task panel of the chat page', async () => {
    shell.chat = 'full';
    renderShell();
    const file = new File(['a'], 'report.pdf', { type: 'application/pdf' });

    expect(dropOn(await screen.findByTestId('task-panel'), file)).toEqual(
      CANCELLED,
    );
    expect(dropped.files).toEqual([file]);
  });

  it('attaches a file dropped on the sidebar of the chat page', async () => {
    shell.chat = 'full';
    renderShell();
    await screen.findByTestId('task-panel');
    const file = new File(['a'], 'logo.png', { type: 'image/png' });

    expect(dropOn(screen.getByTestId('sidebar'), file)).toEqual(CANCELLED);
    expect(dropped.files).toEqual([file]);
  });

  it('leaves a text drag on the chat page alone', async () => {
    shell.chat = 'full';
    renderShell();
    const panel = await screen.findByTestId('task-panel');
    const dataTransfer = {
      files: [],
      items: [{ kind: 'string' }],
      types: ['text/plain'],
    };

    expect(fireEvent.dragOver(panel, { dataTransfer })).toBe(true);
    expect(fireEvent.drop(panel, { dataTransfer })).toBe(true);
    expect(dropped.files).toEqual([]);
  });

  it('attaches a file dropped on the dock', async () => {
    shell.chat = undefined;
    renderShell();
    const file = new File(['a'], 'leads.csv', { type: 'text/csv' });

    expect(dropOn(await screen.findByTestId('chat-column'), file)).toEqual(
      CANCELLED,
    );
    expect(dropped.files).toEqual([file]);
  });

  it('leaves a file dropped on the page beside the dock alone', async () => {
    shell.chat = undefined;
    renderShell();
    await screen.findByTestId('chat-column');
    const file = new File(['a'], 'logo.png', { type: 'image/png' });

    expect(dropOn(screen.getByTestId('host-page'), file)).toEqual(UNTOUCHED);
    expect(dropOn(screen.getByTestId('sidebar'), file)).toEqual(UNTOUCHED);
    expect(dropped.files).toEqual([]);
  });
});

const CANCELLED = [false, false];
const UNTOUCHED = [true, true];

function Shell() {
  const rootRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={rootRef}>
      <nav data-testid="sidebar">sidebar</nav>
      <ChatPanel pageRootRef={rootRef} />
      <main data-testid="host-page">flows</main>
    </div>
  );
}

function renderShell() {
  const router = createMemoryRouter([{ path: '/', element: <Shell /> }]);
  render(<RouterProvider router={router} />);
}

function dropOn(target: HTMLElement, file: File): boolean[] {
  const dataTransfer = {
    files: [file],
    items: [{ kind: 'file' }],
    types: ['Files'],
  };
  return [
    fireEvent.dragOver(target, { dataTransfer }),
    fireEvent.drop(target, { dataTransfer }),
  ];
}
