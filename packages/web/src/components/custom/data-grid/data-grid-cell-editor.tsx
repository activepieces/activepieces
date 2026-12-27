'use client';

import type { RowData } from '@tanstack/react-table';
import * as React from 'react';

import {
  DataGridCell,
  useCellValue,
} from '@/components/custom/data-grid/data-grid-cell';
import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridCellProps } from '@/components/custom/data-grid/lib/data-grid-types';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';
const CELL_EDITOR_CLASS_NAME =
  'max-w-(--radix-popover-content-available-width) rounded-none p-0 ring-inset data-open:animate-none data-closed:animate-none';

interface EditorCellProps<TData extends RowData>
  extends DataGridCellProps<TData> {
  children?: React.ReactNode;
}

export function EditorCell<TData extends RowData>({
  children,
  ...props
}: EditorCellProps<TData>) {
  const { cell, isEditing, readOnly } = props;
  const meta = cell.column.columnDef.meta;
  const Editor = meta?.editor;
  const value = useCellValue(cell);
  const pendingDraft = isEditing ? cell.table.getEditingDraft() : null;
  const containerRef = React.useRef<HTMLDivElement>(null);

  const onCommit = React.useCallback(
    (newValue: unknown) => {
      cell.table.setEditingDraft(newValue);
      cell.table.stopEditing();
    },
    [cell],
  );

  const onChange = React.useCallback(
    (newValue: unknown) => cell.setValue(newValue),
    [cell],
  );

  const onCancel = React.useCallback(() => {
    cell.table.discardEditingDraft();
    cell.table.stopEditing();
  }, [cell]);

  const onEscapeKeyDown = React.useCallback(
    (event: KeyboardEvent) => {
      event.preventDefault();
      onCancel();
    },
    [onCancel],
  );

  return (
    <DataGridCell<TData>
      {...props}
      ref={containerRef}
      onCancel={onCancel}
      onMouseDown={isEditing ? onEditingCellMouseDown : undefined}
    >
      {Editor ? (
        <CellEditorPopover
          cell={cell}
          open={isEditing}
          readOnly={readOnly}
          containerRef={containerRef}
          anchorAtEditStart
          className="min-w-(--radix-popover-trigger-width)"
          onEscapeKeyDown={onEscapeKeyDown}
          onKeyDown={onCellEditorKeyDown}
        >
          <Editor
            columnId={cell.column.id}
            value={pendingDraft ? pendingDraft.value : value}
            pendingChar={isEditing ? getPendingChar(cell) : null}
            onCommit={onCommit}
            onChange={onChange}
          />
        </CellEditorPopover>
      ) : null}
      {children ?? (
        <span data-slot="data-grid-cell-content" dir="auto">
          {dataGridCellValues.getTextCellValue(value)}
        </span>
      )}
    </DataGridCell>
  );
}

interface CellEditorPopoverProps<TData extends RowData>
  extends Omit<
    React.ComponentProps<typeof PopoverContent>,
    'align' | 'alignOffset' | 'sideOffset'
  > {
  cell: DataGridCellProps<TData>['cell'];
  open: boolean;
  readOnly: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onOpenChange?: (open: boolean) => void;
  onOpenFocus?: () => void;
  overlap?: boolean;
  anchorAtEditStart?: boolean;
}

export function CellEditorPopover<TData extends RowData>({
  cell,
  open,
  readOnly,
  containerRef,
  onOpenChange,
  onOpenFocus,
  overlap,
  anchorAtEditStart,
  className,
  ...props
}: CellEditorPopoverProps<TData>) {
  const editStartAnchorRef = useEditStartAnchorRef({
    cell,
    containerRef,
    overlap: overlap ?? false,
  });
  const onEditorOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (onOpenChange) {
        onOpenChange(nextOpen);
      } else {
        setCellEditing(cell, nextOpen, readOnly);
      }
    },
    [cell, readOnly, onOpenChange],
  );

  const { onPointerDownOutside, onCloseAutoFocus } =
    useCellEditorDismiss(containerRef);

  const onOpenAutoFocus = React.useCallback(
    (event: Event) => {
      event.preventDefault();
      onOpenFocus?.();
    },
    [onOpenFocus],
  );

  return (
    <Popover open={open} onOpenChange={onEditorOpenChange}>
      {anchorAtEditStart ? (
        <PopoverAnchor virtualRef={editStartAnchorRef} />
      ) : (
        <PopoverAnchor asChild>
          <div
            className={cn('absolute', overlap ? 'inset-x-0 top-0' : 'inset-0')}
          />
        </PopoverAnchor>
      )}
      <PopoverContent
        aria-label={dataGridColumnLayout.getColumnLabel(cell.column)}
        data-grid-cell-editor=""
        align="start"
        sideOffset={0}
        className={cn(CELL_EDITOR_CLASS_NAME, className)}
        onOpenAutoFocus={onOpenFocus ? onOpenAutoFocus : undefined}
        onPointerDownOutside={onPointerDownOutside}
        onCloseAutoFocus={onCloseAutoFocus}
        {...props}
      />
    </Popover>
  );
}

function useEditStartAnchorRef<TData extends RowData>({
  cell,
  containerRef,
  overlap,
}: {
  cell: DataGridCellProps<TData>['cell'];
  containerRef: React.RefObject<HTMLDivElement | null>;
  overlap: boolean;
}): React.RefObject<{ getBoundingClientRect: () => DOMRect }> {
  return React.useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => {
          const editingSession = cell.table.getEditingCell();
          const editStartRect = editingSession
            ? editStartAnchorRects.get(editingSession)
            : undefined;
          if (editStartRect) {
            return editStartRect;
          }
          const cellRect =
            containerRef.current?.getBoundingClientRect() ?? new DOMRect();
          const rect = overlap
            ? new DOMRect(cellRect.x, cellRect.y, cellRect.width, 0)
            : cellRect;
          if (editingSession && containerRef.current) {
            editStartAnchorRects.set(editingSession, rect);
          }
          return rect;
        },
      },
    }),
    [cell, containerRef, overlap],
  );
}

const editStartAnchorRects = new WeakMap<object, DOMRect>();

interface UseCellDraftOptions<TValue> {
  key: unknown;
  fallback: TValue;
  editStartValue?: TValue;
  enabled?: boolean;
}

function useCellDraft<TValue>({
  key,
  fallback,
  editStartValue,
  enabled = true,
}: UseCellDraftOptions<TValue>) {
  const [draft, setDraft] = React.useState<{
    key: unknown;
    value: TValue;
  } | null>(null);

  React.useEffect(() => {
    if (!enabled) {
      setDraft(null);
    }
  }, [enabled]);

  const value = getDraftValue({
    draft,
    key,
    fallback,
    editStartValue,
    enabled,
  });

  const setDraftValue = React.useCallback(
    (newValue: TValue) => setDraft({ key, value: newValue }),
    [key],
  );

  const clearDraft = React.useCallback(() => setDraft(null), []);

  return { value, setDraftValue, clearDraft };
}

function getDraftValue<TValue>({
  draft,
  key,
  fallback,
  editStartValue,
  enabled,
}: {
  draft: { key: unknown; value: TValue } | null;
  key: unknown;
  fallback: TValue;
  editStartValue: TValue | undefined;
  enabled: boolean;
}): TValue {
  if (!enabled) {
    return fallback;
  }
  if (draft === null) {
    return editStartValue ?? fallback;
  }
  return draft.key === key ? draft.value : fallback;
}

function useCellEditorDismiss(
  containerRef: React.RefObject<HTMLDivElement | null>,
) {
  const onPointerDownOutside = React.useCallback(
    (event: Event) => {
      const container = containerRef.current;
      if (event.target instanceof Node && container?.contains(event.target)) {
        event.preventDefault();
      }
    },
    [containerRef],
  );

  const onCloseAutoFocus = React.useCallback(
    (event: Event) => {
      event.preventDefault();
      if (document.activeElement === document.body) {
        containerRef.current?.focus();
      }
    },
    [containerRef],
  );

  return { onPointerDownOutside, onCloseAutoFocus };
}

function setCellEditing<TData extends RowData>(
  cell: DataGridCellProps<TData>['cell'],
  open: boolean,
  readOnly: boolean,
) {
  if (open && !readOnly) {
    cell.startEditing();
  } else {
    cell.table.stopEditing();
  }
}

function getPendingChar<TData extends RowData>(
  cell: DataGridCellProps<TData>['cell'],
) {
  return cell.table.getEditingCell()?.pendingChar ?? null;
}

function onEditingCellMouseDown(event: React.MouseEvent) {
  if (
    event.target instanceof Node &&
    event.currentTarget.contains(event.target)
  ) {
    event.preventDefault();
  }
}

function onCellEditorKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key === 'Tab' || event.key === 'Enter') event.stopPropagation();
}

export const cellEditor = {
  useCellDraft,
  getPendingChar,
  onEditingCellMouseDown,
};
