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
  multiple?: boolean;
  disabled?: boolean;
};

const FileUploadContext = createContext<FileUploadContextValue | null>(null);

export type FileUploadProps = {
  onFilesAdded: (files: File[]) => void;
  children: React.ReactNode;
  multiple?: boolean;
  accept?: string;
  disabled?: boolean;
  dropScope?: () => HTMLElement | null;
};

function FileUpload({
  onFilesAdded,
  children,
  multiple = true,
  accept,
  disabled = false,
  dropScope,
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
    const isOverScope = (e: DragEvent) => {
      if (isNil(dropScope)) return true;
      const scope = dropScope();
      return (
        !isNil(scope) && e.target instanceof Node && scope.contains(e.target)
      );
    };
    const wantsDrop = (e: DragEvent) =>
      !e.defaultPrevented && carriesFiles(e) && isOverScope(e);

    const handleDragOver = (e: DragEvent) => {
      if (!wantsDrop(e)) {
        setIsDragging(false);
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      setIsDragging(true);
    };

    const handleDragLeave = (e: DragEvent) => {
      if (isNil(e.relatedTarget)) setIsDragging(false);
    };

    const handleDrop = (e: DragEvent) => {
      setIsDragging(false);
      if (!wantsDrop(e)) return;
      e.preventDefault();
      if (e.dataTransfer?.files.length) handleFiles(e.dataTransfer.files);
    };

    const stopDragging = () => setIsDragging(false);

    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    window.addEventListener('dragend', stopDragging);
    window.addEventListener('blur', stopDragging);

    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
      window.removeEventListener('dragend', stopDragging);
      window.removeEventListener('blur', stopDragging);
    };
  }, [handleFiles, dropScope]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      handleFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <FileUploadContext.Provider
      value={{ isDragging, inputRef, multiple, disabled }}
    >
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

export { FileUpload, FileUploadTrigger, useFileUploadDragging };
