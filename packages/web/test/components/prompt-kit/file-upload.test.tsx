/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FileUpload } from '@/components/prompt-kit/file-upload';

afterEach(() => {
  cleanup();
});

describe('FileUpload with a drop scope', () => {
  it('leaves drag and drop outside the scope to other drop zones', () => {
    const onFilesAdded = vi.fn();
    const scope = createRef<HTMLDivElement>();
    render(
      <>
        <FileUpload onFilesAdded={onFilesAdded} dropScope={scope}>
          <div ref={scope}>composer</div>
        </FileUpload>
        <div data-testid="other-zone">brand image</div>
      </>,
    );
    const other = screen.getByTestId('other-zone');
    const file = new File(['a'], 'logo.png', { type: 'image/png' });
    const dataTransfer = { files: [file], items: [{ kind: 'file' }] };

    const dragOverNotCancelled = fireEvent.dragOver(other, { dataTransfer });
    const dropNotCancelled = fireEvent.drop(other, { dataTransfer });

    expect(dragOverNotCancelled).toBe(true);
    expect(dropNotCancelled).toBe(true);
    expect(onFilesAdded).not.toHaveBeenCalled();
  });

  it('adds files dropped on the scope', () => {
    const onFilesAdded = vi.fn();
    const scope = createRef<HTMLDivElement>();
    render(
      <FileUpload onFilesAdded={onFilesAdded} dropScope={scope}>
        <div ref={scope} data-testid="composer">
          composer
        </div>
      </FileUpload>,
    );
    const file = new File(['a'], 'leads.csv', { type: 'text/csv' });

    fireEvent.drop(screen.getByTestId('composer'), {
      dataTransfer: { files: [file], items: [{ kind: 'file' }] },
    });

    expect(onFilesAdded).toHaveBeenCalledWith([file]);
  });
});
