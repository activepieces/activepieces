/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
          dropScope={() => screen.queryByTestId('chat-panel')}
        >
          <DragState />
        </FileUpload>
      </div>
      <div data-testid="host-page">builder</div>
    </>,
  );
  return onFilesAdded;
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

  it('leaves a file drag over the page beside the chat alone', () => {
    const onFilesAdded = renderChat();
    const host = screen.getByTestId('host-page');
    const file = new File(['a'], 'logo.png', { type: 'image/png' });

    expect(fireEvent.dragOver(host, { dataTransfer: fileDrag(file) })).toBe(
      true,
    );
    expect(fireEvent.drop(host, { dataTransfer: fileDrag(file) })).toBe(true);
    expect(onFilesAdded).not.toHaveBeenCalled();
  });

  it('clears the drop state when the drag ends without a drop', () => {
    renderChat();
    const list = screen.getByTestId('message-list');
    const file = new File(['a'], 'leads.csv', { type: 'text/csv' });

    fireEvent.dragOver(list, { dataTransfer: fileDrag(file) });
    expect(screen.getByTestId('drag-state').textContent).toBe('true');

    fireEvent.dragEnd(window);
    expect(screen.getByTestId('drag-state').textContent).toBe('false');
  });

  it('clears the drop state when the file moves off the chat', () => {
    renderChat();
    const file = new File(['a'], 'leads.csv', { type: 'text/csv' });

    fireEvent.dragOver(screen.getByTestId('message-list'), {
      dataTransfer: fileDrag(file),
    });
    fireEvent.dragOver(screen.getByTestId('host-page'), {
      dataTransfer: fileDrag(file),
    });

    expect(screen.getByTestId('drag-state').textContent).toBe('false');
  });
});
