import type { RowData, Table } from '@tanstack/react-table';
import * as React from 'react';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';

const COLUMN_RESIZE_STEP = 10;

function useDataGridHeaderKeyboard<TData extends RowData>({
  tableRef,
  dataGridRef,
  headerRef,
  getColumnIds,
  getNavigableColumnIds,
  focusCell,
}: UseDataGridHeaderKeyboardParams<TData>) {
  const getRowIdAtDisplayIndex = React.useCallback(
    (displayIndex: number) =>
      tableRef.current?.getRowModel().rows[displayIndex]?.id,
    [tableRef],
  );

  const skipDataGridTabStop = React.useCallback(() => {
    const container = dataGridRef.current;
    if (!container) return;

    container.tabIndex = -1;
    requestAnimationFrame(() => {
      container.tabIndex = 0;
    });
  }, [dataGridRef]);

  const getColumnHeaderTrigger = React.useCallback(
    (columnId: string) => {
      return (
        headerRef.current?.querySelector<HTMLElement>(
          `[data-slot="data-grid-header-cell"][data-column-id="${CSS.escape(
            columnId,
          )}"] :is(button, [role="checkbox"])`,
        ) ?? null
      );
    },
    [headerRef],
  );

  const focusColumnHeader = React.useCallback(
    (columnId: string) => {
      const trigger = getColumnHeaderTrigger(columnId);
      if (!trigger) return false;

      tableRef.current?.resetCellSelection(true);
      tableRef.current?.clearRowSelection();
      tableRef.current?.setEditingCell(null);
      trigger.focus();
      return true;
    },
    [getColumnHeaderTrigger, tableRef],
  );

  const onColumnHeaderKeyDown = React.useCallback(
    (event: KeyboardEvent, columnId: string) => {
      const { key, shiftKey, ctrlKey, metaKey, altKey } = event;
      const isHorizontalArrow = key === 'ArrowLeft' || key === 'ArrowRight';
      if (ctrlKey || metaKey || (altKey && (shiftKey || !isHorizontalArrow))) {
        return false;
      }

      const headerColumnIds = getColumnIds().filter((id) =>
        getColumnHeaderTrigger(id),
      );
      const headerIndex = headerColumnIds.indexOf(columnId);
      if (headerIndex === -1) return false;

      function focusColumnHeaderAt(index: number) {
        const targetColumnId = headerColumnIds[index];
        if (targetColumnId) focusColumnHeader(targetColumnId);
      }

      function resizeColumnBy(delta: number) {
        const currentTable = tableRef.current;
        const column = currentTable?.getColumn(columnId);
        if (!currentTable || !column?.getCanResize()) return;

        const defaultColumnDef = currentTable.getDefaultColumnDef();
        const minSize =
          column.columnDef.minSize ?? defaultColumnDef.minSize ?? 0;
        const maxSize =
          column.columnDef.maxSize ??
          defaultColumnDef.maxSize ??
          Number.POSITIVE_INFINITY;
        const size = Math.min(
          Math.max(column.getSize() + delta, minSize),
          maxSize,
        );
        currentTable.setColumnSizing((prev) => ({ ...prev, [columnId]: size }));
      }

      switch (key) {
        case 'ArrowLeft':
        case 'ArrowRight': {
          const step = key === 'ArrowRight' ? 1 : -1;
          if (altKey) {
            resizeColumnBy(step * COLUMN_RESIZE_STEP);
          } else if (shiftKey) {
            const column = tableRef.current?.getColumn(columnId);
            column?.move(step);
          } else {
            focusColumnHeaderAt(headerIndex + step);
          }
          break;
        }
        case 'Home':
          focusColumnHeaderAt(0);
          break;
        case 'End':
          focusColumnHeaderAt(headerColumnIds.length - 1);
          break;
        case 'ArrowUp':
          break;
        case 'ArrowDown': {
          event.stopPropagation();
          const firstRowId = getRowIdAtDisplayIndex(0);
          if (!firstRowId) break;
          tableRef.current?.clearRowSelection();
          focusCell(firstRowId, columnId);
          break;
        }
        case 'Escape':
          return true;
        case 'Tab':
          if (shiftKey) {
            if (headerIndex === 0) {
              skipDataGridTabStop();
              return true;
            }
            focusColumnHeaderAt(headerIndex - 1);
          } else if (headerIndex < headerColumnIds.length - 1) {
            focusColumnHeaderAt(headerIndex + 1);
          } else {
            const firstRowId = getRowIdAtDisplayIndex(0);
            const firstColumnId = getNavigableColumnIds()[0];
            if (!firstRowId || !firstColumnId) return true;
            tableRef.current?.clearRowSelection();
            focusCell(firstRowId, firstColumnId);
          }
          break;
        default:
          return false;
      }

      event.preventDefault();
      return true;
    },
    [
      getColumnIds,
      getNavigableColumnIds,
      getColumnHeaderTrigger,
      focusColumnHeader,
      skipDataGridTabStop,
      focusCell,
      getRowIdAtDisplayIndex,
      tableRef,
    ],
  );

  return { skipDataGridTabStop, focusColumnHeader, onColumnHeaderKeyDown };
}

type UseDataGridHeaderKeyboardParams<TData extends RowData> = {
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
  headerRef: React.RefObject<HTMLDivElement | null>;
  getColumnIds: () => string[];
  getNavigableColumnIds: () => string[];
  focusCell: (rowId: string, columnId: string) => void;
};

export { useDataGridHeaderKeyboard };
