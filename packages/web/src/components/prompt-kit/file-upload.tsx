import { isNil } from '@activepieces/core-utils';
import {
  Children,
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import { cn } from '@/lib/utils';

type FileUploadContextValue = {
  isDragging: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
};

const FileUploadContext = createContext<FileUploadContextValue | null>(null);

export type FileUploadProps = {
  onFilesAdded: (files: File[]) => void;
  children: React.ReactNode;
  multiple?: boolean;
  accept?: string;
  disabled?: boolean;
  dropZone: () => HTMLElement | null;
};

function FileUpload({
  onFilesAdded,
  children,
  multiple = true,
  accept,
  disabled = false,
  dropZone,
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = useCallback(
    (files: FileList) => {
      const newFiles = Array.from(files);
      if (multiple) {
        onFilesAdded(newFiles);
      } else {
        onFilesAdded(newFiles.slice(0, 1));
      }
    },
    [multiple, onFilesAdded],
  );

  useEffect(() => {
    const zone = dropZone();
    if (isNil(zone)) return;
    const wantsDrop = (e: DragEvent) => !e.defaultPrevented && carriesFiles(e);

    const handleDragOver = (e: DragEvent) => {
      if (!wantsDrop(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      setIsDragging(true);
    };

    const handleDragLeave = (e: DragEvent) => {
      const to = e.relatedTarget;
      if (!(to instanceof Node) || !zone.contains(to)) setIsDragging(false);
    };

    const handleDrop = (e: DragEvent) => {
      if (!wantsDrop(e)) return;
      e.preventDefault();
      if (e.dataTransfer?.files.length) handleFiles(e.dataTransfer.files);
    };

    const stopDragging = () => setIsDragging(false);

    zone.addEventListener('dragover', handleDragOver);
    zone.addEventListener('dragleave', handleDragLeave);
    zone.addEventListener('drop', handleDrop);
    zone.addEventListener('drop', stopDragging, true);
    zone.addEventListener('dragend', stopDragging, true);

    return () => {
      zone.removeEventListener('dragover', handleDragOver);
      zone.removeEventListener('dragleave', handleDragLeave);
      zone.removeEventListener('drop', handleDrop);
      zone.removeEventListener('drop', stopDragging, true);
      zone.removeEventListener('dragend', stopDragging, true);
      setIsDragging(false);
    };
  }, [handleFiles, dropZone]);

  useEffect(() => {
    if (!isDragging) return;
    const stopDragging = () => setIsDragging(false);
    const stopOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stopDragging();
    };
    window.addEventListener('blur', stopDragging);
    document.addEventListener('keydown', stopOnEscape);
    return () => {
      window.removeEventListener('blur', stopDragging);
      document.removeEventListener('keydown', stopOnEscape);
    };
  }, [isDragging]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      handleFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <FileUploadContext.Provider value={{ isDragging, inputRef }}>
      <input
        type="file"
        ref={inputRef}
        onChange={handleFileSelect}
        className="hidden"
        multiple={multiple}
        accept={accept}
        aria-hidden
        disabled={disabled}
      />
      {children}
    </FileUploadContext.Provider>
  );
}

function useFileUploadDragging(): boolean {
  return useContext(FileUploadContext)?.isDragging ?? false;
}

function carriesFiles(event: DragEvent): boolean {
  const transfer = event.dataTransfer;
  if (isNil(transfer)) return false;
  return (
    Array.from(transfer.types ?? []).includes('Files') ||
    Array.from(transfer.items ?? []).some((item) => item.kind === 'file')
  );
}

export type FileUploadTriggerProps =
  React.ComponentPropsWithoutRef<'button'> & {
    asChild?: boolean;
  };

function FileUploadTrigger({
  asChild = false,
  className,
  children,
  ...props
}: FileUploadTriggerProps) {
  const context = useContext(FileUploadContext);
  const handleClick = () => context?.inputRef.current?.click();

  if (asChild) {
    const child = Children.only(children) as React.ReactElement<
      React.HTMLAttributes<HTMLElement>
    >;
    return cloneElement(child, {
      ...props,
      role: 'button',
      className: cn(className, child.props.className),
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        handleClick();
        child.props.onClick?.(e as React.MouseEvent<HTMLElement>);
      },
    });
  }

  return (
    <button
      type="button"
      className={className}
      onClick={handleClick}
      {...props}
    >
      {children}
    </button>
  );
}

function useFileUploadPicker(): () => void {
  const context = useContext(FileUploadContext);
  return () => context?.inputRef.current?.click();
}

export {
  FileUpload,
  FileUploadTrigger,
  useFileUploadDragging,
  useFileUploadPicker,
};
