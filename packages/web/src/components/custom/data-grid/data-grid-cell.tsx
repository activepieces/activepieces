'use client';

import type { Cell, RowData } from '@tanstack/react-table';
import * as React from 'react';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { dataGridDom } from '@/components/custom/data-grid/lib/data-grid-dom';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type {
  DataGridCellProps,
  StopEditingOptions,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { useComposedRefs } from '@/lib/compose-refs';
import { cn } from '@/lib/utils';

interface DataGridCellElementProps<TData extends RowData>
  extends DataGridCellProps<TData>,
    React.ComponentProps<'div'> {
  onCommit?: (options?: StopEditingOptions) => void;
  onCancel?: () => void;
  commitOnEnter?: boolean;
}

export function DataGridCell<TData extends RowData>({
  cell,
  columnIndex,
  isEditing,
  isFocused,
  isSelected,
  isRowHighlighted,
  readOnly,
  rowHeight,
  width,
  pinned,
  pinnedOffset,
  onCommit,
  onCancel,
  commitOnEnter = false,
  ref,
  ...props
}: DataGridCellElementProps<TData>) {
  const rowId = cell.row.id;
  const columnId = cell.column.id;
  const cellRef = React.useRef<HTMLDivElement>(null);
  const composedRef = useComposedRefs(ref, cellRef);

  React.useLayoutEffect(() => {
    if (!isFocused || isEditing) return;
    const element = cellRef.current;
    const grid = element?.closest('[role="grid"]');
    const active = document.activeElement;
    if (!element || !grid || element.contains(active)) return;
    const isPageFocused = !active || active === document.body;
    const activeGrid = active
      ?.closest('[data-slot="data-grid-cell"]')
      ?.closest('[role="grid"]');
    if (!isPageFocused && active !== grid && activeGrid !== grid) return;
    dataGridDom.getCellFocusTarget(element).focus({ preventScroll: true });
  }, [isFocused, isEditing]);

  const isSelectionTinted = (isSelected || isRowHighlighted) && !isEditing;

  const onKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (isEditing) {
        if (event.nativeEvent.isComposing) return;
        const commit = (options?: StopEditingOptions) => {
          event.preventDefault();
          event.stopPropagation();
          if (onCommit) {
            onCommit(options);
          } else {
            cell.table.stopEditing(options);
          }
        };

        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (onCancel) {
            onCancel();
          } else {
            cell.table.stopEditing();
          }
        } else if (event.key === 'Tab') {
          commit({ direction: event.shiftKey ? 'shift+tab' : 'tab' });
        } else if (event.key === 'Enter') {
          const isNewLineInTextArea =
            event.shiftKey && event.target instanceof HTMLTextAreaElement;
          if (
            event.ctrlKey ||
            event.metaKey ||
            (commitOnEnter && !isNewLineInTextArea)
          ) {
            commit();
          }
        }
        return;
      }

      if (event.defaultPrevented) return;

      if (
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === 'PageUp' ||
        event.key === 'PageDown' ||
        event.key === 'Tab'
      ) {
        return;
      }

      if (!isFocused || readOnly) return;

      const isPrintable =
        event.key.length === 1 && !event.ctrlKey && !event.metaKey;

      if (event.key === 'F2' || event.key === 'Enter' || isPrintable) {
        event.preventDefault();
        event.stopPropagation();
        cell.startEditing(isPrintable ? { pendingChar: event.key } : undefined);
      }
    },
    [cell, isFocused, isEditing, readOnly, onCommit, onCancel, commitOnEnter],
  );

  return (
    <div
      role="gridcell"
      aria-colindex={columnIndex + 1}
      aria-selected={isSelected}
      aria-readonly={readOnly || undefined}
      {...props}
      ref={composedRef}
      data-slot="data-grid-cell"
      data-testid={`data-grid-cell-${rowId}-${columnId}`}
      data-row-id={rowId}
      data-column-id={columnId}
      data-editing={isEditing ? '' : undefined}
      data-focused={isFocused ? '' : undefined}
      data-selected={isSelected ? '' : undefined}
      tabIndex={isFocused && !isEditing ? 0 : -1}
      className={cn(
        'border-e border-b px-2 pt-1.75 pb-2 text-start text-sm outline-none has-data-[slot=checkbox]:pt-2.5 has-data-[slot=switch]:pt-2.5 **:data-[slot=data-grid-cell-content]:not-[[contenteditable=true]]:w-fit **:data-[slot=data-grid-cell-content]:not-[[contenteditable=true]]:max-w-full **:data-[slot=data-grid-cell-content]:not-[[contenteditable=true]]:wrap-anywhere',
        {
          'ring-1 ring-inset': isFocused,
          'ring-gray-8': isFocused,
          'bg-gray-1': !isSelectionTinted,
          [dataGridColumnLayout.CELL_TINTS.tinted]: isSelectionTinted,
          [dataGridColumnLayout.CELL_TINTS.selected]: isSelectionTinted,
          'cursor-default': !isEditing,
          'pointer-coarse:text-base': isEditing,
          '**:data-[slot=data-grid-cell-content]:not-[[contenteditable=true]]:block **:data-[slot=data-grid-cell-content]:not-[[contenteditable=true]]:truncate':
            rowHeight === 'short',
          '**:data-[slot=data-grid-cell-content]:not-[[contenteditable=true]]:whitespace-pre-wrap':
            rowHeight === 'auto',
        },
      )}
      style={dataGridColumnLayout.getCellLayoutStyle({
        width,
        pinned,
        pinnedOffset,
      })}
      onKeyDown={onKeyDown}
    />
  );
}

export function useCellValue<TData extends RowData>(
  cell: Cell<DataGridFeatures, TData>,
) {
  const { table } = cell;
  const rowId = cell.row.id;
  const columnId = cell.column.id;

  const subscribe = React.useCallback(
    (onChange: () => void) => table.subscribeCell(rowId, columnId, onChange),
    [table, rowId, columnId],
  );
  const getValue = () => cell.getValue();

  return React.useSyncExternalStore(subscribe, getValue, getValue);
}
