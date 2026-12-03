/**
 * @vitest-environment jsdom
 */
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  FileUpload,
  FileUploadContent,
} from '@/components/prompt-kit/file-upload';

function dragEvent(type: string, types: string[], files: File[] = []) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', {
    value: { types, items: types.map(() => ({})), files },
  });
  return event;
}

function dispatch(event: Event) {
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

function renderUpload() {
  const onFilesAdded = vi.fn();
  render(
    <FileUpload onFilesAdded={onFilesAdded}>
      <FileUploadContent>
        <div>Drop files here</div>
      </FileUploadContent>
    </FileUpload>,
  );
  return { onFilesAdded };
}

describe('FileUpload drag detection', () => {
  it('shows the overlay and takes the files when files are dragged in', () => {
    const { onFilesAdded } = renderUpload();
    const file = new File(['x'], 'a.txt');

    dispatch(dragEvent('dragenter', ['Files']));
    expect(screen.getByText('Drop files here')).toBeDefined();

    const drop = dispatch(dragEvent('drop', ['Files'], [file]));
    expect(drop.defaultPrevented).toBe(true);
    expect(onFilesAdded).toHaveBeenCalledWith([file]);
    expect(screen.queryByText('Drop files here')).toBeNull();
  });

  it('ignores a non-file drag such as a table column being reordered', () => {
    const { onFilesAdded } = renderUpload();

    const enter = dispatch(dragEvent('dragenter', ['text/plain']));
    const over = dispatch(dragEvent('dragover', ['text/plain']));
    expect(screen.queryByText('Drop files here')).toBeNull();
    expect(enter.defaultPrevented).toBe(false);
    expect(over.defaultPrevented).toBe(false);

    const drop = dispatch(dragEvent('drop', ['text/plain']));
    expect(drop.defaultPrevented).toBe(false);
    expect(onFilesAdded).not.toHaveBeenCalled();
  });

  it('does not stay stuck after a non-file drag follows a file drag', () => {
    renderUpload();

    dispatch(dragEvent('dragenter', ['Files']));
    dispatch(dragEvent('dragleave', ['Files']));
    expect(screen.queryByText('Drop files here')).toBeNull();

    dispatch(dragEvent('dragenter', ['text/plain']));
    expect(screen.queryByText('Drop files here')).toBeNull();
  });
});
