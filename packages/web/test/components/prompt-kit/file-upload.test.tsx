/**
 * @vitest-environment jsdom
 */
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FileUpload,
  useFileUploadDragging,
} from '@/components/prompt-kit/file-upload';

afterEach(() => {
  cleanup();
});

const fileDrag = (file: File) => ({
  files: [file],
  items: [{ kind: 'file' }],
  types: ['Files'],
});

function DragState() {
  return (
    <span data-testid="drag-state">{String(useFileUploadDragging())}</span>
  );
}

function renderChat(onFilesAdded = vi.fn()) {
  render(
    <>
      <div data-testid="chat-panel">
        <div data-testid="message-list">messages</div>
        <FileUpload
          onFilesAdded={onFilesAdded}
          dropZone={() => screen.queryByTestId('chat-panel')}
        >
          <DragState />
        </FileUpload>
      </div>
      <div data-testid="host-page">builder</div>
    </>,
  );
  return onFilesAdded;
}

function startDrag() {
  const file = new File(['a'], 'leads.csv', { type: 'text/csv' });
  fireEvent.dragOver(screen.getByTestId('message-list'), {
    dataTransfer: fileDrag(file),
  });
  expect(dragState()).toBe('true');
  return file;
}

function dragLeave(from: string, to: string) {
  const event = createEvent.dragLeave(screen.getByTestId(from));
  Object.defineProperty(event, 'relatedTarget', {
    value: screen.getByTestId(to),
  });
  fireEvent(screen.getByTestId(from), event);
}

function dragState() {
  return screen.getByTestId('drag-state').textContent;
}

describe('FileUpload over the chat panel', () => {
  it('attaches a file dropped on the message list', () => {
    const onFilesAdded = renderChat();
    const list = screen.getByTestId('message-list');
    const file = new File(['a'], 'report.pdf', { type: 'application/pdf' });

    const dragOverNotCancelled = fireEvent.dragOver(list, {
      dataTransfer: fileDrag(file),
    });
    const dropNotCancelled = fireEvent.drop(list, {
      dataTransfer: fileDrag(file),
    });

    expect(dragOverNotCancelled).toBe(false);
    expect(dropNotCancelled).toBe(false);
    expect(onFilesAdded).toHaveBeenCalledWith([file]);
  });

  it.each([
    ['a text', ['text/plain']],
    ['a table column', ['application/x-column', 'text/plain']],
  ])('leaves %s drag over the chat alone', (_name, types) => {
    const onFilesAdded = renderChat();
    const list = screen.getByTestId('message-list');
    const dataTransfer = {
      files: [],
      items: types.map(() => ({ kind: 'string' })),
      types,
    };

    expect(fireEvent.dragOver(list, { dataTransfer })).toBe(true);
    expect(screen.getByTestId('drag-state').textContent).toBe('false');
    expect(fireEvent.drop(list, { dataTransfer })).toBe(true);
    expect(onFilesAdded).not.toHaveBeenCalled();
  });

  it('leaves a file drag outside the drop zone alone', () => {
    const onFilesAdded = renderChat();
    const host = screen.getByTestId('host-page');
    const file = new File(['a'], 'logo.png', { type: 'image/png' });

    expect(fireEvent.dragOver(host, { dataTransfer: fileDrag(file) })).toBe(
      true,
    );
    expect(fireEvent.drop(host, { dataTransfer: fileDrag(file) })).toBe(true);
    expect(onFilesAdded).not.toHaveBeenCalled();
  });

  it('leaves a drag another drop target already took alone', () => {
    const onFilesAdded = renderChat();
    const list = screen.getByTestId('message-list');
    const file = new File(['a'], 'logo.png', { type: 'image/png' });
    list.addEventListener('drop', (e) => e.preventDefault());

    fireEvent.drop(list, { dataTransfer: fileDrag(file) });

    expect(onFilesAdded).not.toHaveBeenCalled();
  });

  it('clears the drop state on drop', () => {
    renderChat();
    const file = startDrag();
    fireEvent.drop(screen.getByTestId('message-list'), {
      dataTransfer: fileDrag(file),
    });
    expect(dragState()).toBe('false');
  });

  it('clears the drop state when a child stops the drop', () => {
    renderChat();
    const file = startDrag();
    const list = screen.getByTestId('message-list');
    list.addEventListener('drop', (e) => e.stopPropagation());

    fireEvent.drop(list, { dataTransfer: fileDrag(file) });

    expect(dragState()).toBe('false');
  });

  it('clears the drop state when the file leaves the drop zone', () => {
    renderChat();
    startDrag();
    dragLeave('chat-panel', 'host-page');
    expect(dragState()).toBe('false');
  });

  it('keeps the drop state while the file moves inside the drop zone', () => {
    renderChat();
    startDrag();
    dragLeave('message-list', 'chat-panel');
    expect(dragState()).toBe('true');
  });

  it.each([
    [
      'the drag ends',
      () => fireEvent.dragEnd(screen.getByTestId('chat-panel')),
    ],
    ['Escape is pressed', () => fireEvent.keyDown(document, { key: 'Escape' })],
    ['the window loses focus', () => fireEvent.blur(window)],
  ])('clears the drop state when %s', (_name, end) => {
    renderChat();
    startDrag();
    end();
    expect(dragState()).toBe('false');
  });
});
