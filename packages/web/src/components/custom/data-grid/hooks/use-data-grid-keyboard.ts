import type { RowData, Table, TableOptions } from '@tanstack/react-table';
import type { Virtualizer } from '@tanstack/react-virtual';
import * as React from 'react';

import { dataGridDom } from '@/components/custom/data-grid/lib/data-grid-dom';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type {
  CreateRowDetails,
  NavigationDirection,
} from '@/components/custom/data-grid/lib/data-grid-types';

const GRID_ENTRY_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
]);

function useDataGridKeyboard<TData extends RowData>({
  tableRef,
  dataGridRef,
  rowVirtualizerRef,
  propsRef,
  getIsSelectableColumnId,
  getNavigableColumnIds,
  runAddRowAction,
  focusEntryCell,
  focusColumnHeader,
  onColumnHeaderKeyDown,
  skipDataGridTabStop,
}: UseDataGridKeyboardParams<TData>) {
  const onRowsDelete = React.useCallback(
    (rowIds: string[]) => {
      tableRef.current?.deleteRows(rowIds);
      tableRef.current?.endCellDrag();
    },
    [tableRef],
  );

  const onDataGridKeyDown = React.useCallback(
    (event: KeyboardEvent) => {
      const currentTable = tableRef.current;
      if (!currentTable) return;

      const cellSelection = currentTable.atoms.cellSelection.get();
      const focusedCell =
        dataGridSelection.getFocusedCellPosition(cellSelection);
      const hasCellRangeSelection =
        dataGridSelection.getHasCellRangeSelection(cellSelection);
      const { key, ctrlKey, metaKey, shiftKey, altKey } = event;
      const isCtrlPressed = ctrlKey || metaKey;

      if (currentTable.getEditingCell()) return;

      const headerCell =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              '[data-slot="data-grid-header-cell"]',
            )
          : null;
      const headerColumnId = headerCell?.dataset.columnId;
      if (headerColumnId && onColumnHeaderKeyDown(event, headerColumnId)) {
        return;
      }

      if (
        isCtrlPressed &&
        (key === 'Backspace' || key === 'Delete') &&
        !propsRef.current.readOnly &&
        propsRef.current.enableRowDeletion
      ) {
        const rowIds = new Set<string>();

        if (currentTable.getHasRowSelection()) {
          const rowSelection = currentTable.atoms.rowSelection.get();
          for (const row of currentTable.getRowModel().rows) {
            if (rowSelection[row.id]) rowIds.add(row.id);
          }
        } else if (hasCellRangeSelection) {
          for (const { rowId } of currentTable.getSelectedCells()) {
            rowIds.add(rowId);
          }
        } else if (focusedCell) {
          rowIds.add(focusedCell.rowId);
        }

        if (rowIds.size > 0) {
          event.preventDefault();
          onRowsDelete(Array.from(rowIds));
        }
        return;
      }

      if (!focusedCell) {
        if (
          event.target === dataGridRef.current &&
          !altKey &&
          !shiftKey &&
          !isCtrlPressed &&
          GRID_ENTRY_KEYS.has(key) &&
          focusEntryCell()
        ) {
          event.preventDefault();
        }
        return;
      }

      if (
        !headerColumnId &&
        (key === 'ContextMenu' || (shiftKey && key === 'F10'))
      ) {
        event.preventDefault();
        const container = dataGridRef.current;
        const cellElement =
          container &&
          dataGridDom.getCellElement(
            container,
            focusedCell.rowId,
            focusedCell.columnId,
          );
        if (!cellElement) return;
        const rect = cellElement.getBoundingClientRect();
        currentTable.openContextMenu({
          x: rect.left,
          y: rect.bottom,
        });
        return;
      }

      let direction: NavigationDirection | null = null;

      const isNonSelectableCellFocused = !getIsSelectableColumnId(
        focusedCell.columnId,
      );

      if (
        isNonSelectableCellFocused &&
        shiftKey &&
        (key.startsWith('Arrow') ||
          key === 'Home' ||
          key === 'End' ||
          key === 'PageUp' ||
          key === 'PageDown')
      ) {
        event.preventDefault();
        return;
      }

      const canCopyCells =
        !isNonSelectableCellFocused || currentTable.getHasRowSelection();

      if (isCtrlPressed && !shiftKey && key === 'a') {
        event.preventDefault();
        currentTable.selectAllDataCells();
        return;
      }

      if (isCtrlPressed && !shiftKey && key === 'c' && canCopyCells) {
        event.preventDefault();
        currentTable.copySelectedCells().catch(() => undefined);
        return;
      }

      if (
        isCtrlPressed &&
        !shiftKey &&
        key === 'x' &&
        canCopyCells &&
        !propsRef.current.readOnly
      ) {
        event.preventDefault();
        currentTable.cutSelectedCells().catch(() => undefined);
        return;
      }

      if (
        propsRef.current.enablePaste &&
        !propsRef.current.readOnly &&
        isCtrlPressed &&
        !shiftKey &&
        key === 'v' &&
        !isNonSelectableCellFocused
      ) {
        return;
      }

      if (
        (key === 'Delete' || key === 'Backspace') &&
        !isCtrlPressed &&
        !isNonSelectableCellFocused &&
        !propsRef.current.readOnly
      ) {
        const cellsToClear = currentTable.getSelectedCells();

        if (cellsToClear.length > 0) {
          event.preventDefault();

          currentTable.clearCells(cellsToClear);

          if (hasCellRangeSelection) {
            currentTable.clearSelection();
          }
        }
        return;
      }

      if (
        key === 'Enter' &&
        shiftKey &&
        !propsRef.current.readOnly &&
        propsRef.current.createRowForAddAction
      ) {
        event.preventDefault();
        const currentColumnId = isNonSelectableCellFocused
          ? getNavigableColumnIds()[0]
          : focusedCell.columnId;

        runAddRowAction(
          { reason: 'insert-below', event, afterRowId: focusedCell.rowId },
          currentColumnId,
        );
        return;
      }

      switch (key) {
        case 'ArrowUp':
          if (altKey && !isCtrlPressed && !shiftKey) {
            direction = 'pageup';
          } else if (isCtrlPressed) {
            direction = 'ctrl+up';
          } else if (
            !shiftKey &&
            dataGridSelection.getRowDisplayIndex(
              currentTable,
              focusedCell.rowId,
            ) === 0 &&
            focusColumnHeader(focusedCell.columnId)
          ) {
            event.preventDefault();
            return;
          } else {
            direction = 'up';
          }
          break;
        case 'ArrowDown':
          if (altKey && !isCtrlPressed && !shiftKey) {
            direction = 'pagedown';
          } else {
            direction = isCtrlPressed ? 'ctrl+down' : 'down';
          }
          break;
        case 'ArrowLeft':
          if (isCtrlPressed) {
            direction = 'home';
          } else {
            direction = 'left';
          }
          break;
        case 'ArrowRight':
          if (isCtrlPressed) {
            direction = 'end';
          } else {
            direction = 'right';
          }
          break;
        case 'Home':
          direction = isCtrlPressed ? 'ctrl+home' : 'home';
          break;
        case 'End':
          direction = isCtrlPressed ? 'ctrl+end' : 'end';
          break;
        case 'PageUp':
          direction = altKey ? 'pageleft' : 'pageup';
          break;
        case 'PageDown':
          direction = altKey ? 'pageright' : 'pagedown';
          break;
        case 'Escape':
          if (event.defaultPrevented) return;
          if (hasCellRangeSelection || currentTable.getHasRowSelection()) {
            event.preventDefault();
            currentTable.clearSelection();
          }
          return;
        case 'Tab': {
          if (isCtrlPressed || altKey) return;

          direction = shiftKey ? 'shift+tab' : 'tab';
          if (!currentTable.getNavigationTarget(focusedCell, direction)) {
            if (shiftKey) skipDataGridTabStop();
            return;
          }
          break;
        }
      }

      if (!direction) return;
      event.preventDefault();

      const extend = shiftKey && key !== 'Tab';
      const pageSize = rowVirtualizerRef.current?.getVirtualItems().length;

      if (!extend && hasCellRangeSelection) currentTable.clearSelection();
      currentTable.navigate(direction, { extend, pageSize });
    },
    [
      propsRef,
      getNavigableColumnIds,
      getIsSelectableColumnId,
      onRowsDelete,
      runAddRowAction,
      focusColumnHeader,
      onColumnHeaderKeyDown,
      skipDataGridTabStop,
      focusEntryCell,
      dataGridRef,
      rowVirtualizerRef,
      tableRef,
    ],
  );

  const onDataGridPaste = React.useCallback(
    (event: ClipboardEvent) => {
      const currentTable = tableRef.current;
      const clipboardData = event.clipboardData;
      if (
        !currentTable ||
        !clipboardData ||
        !propsRef.current.enablePaste ||
        propsRef.current.readOnly ||
        currentTable.getEditingCell()
      ) {
        return;
      }
      const focusedCell = dataGridSelection.getFocusedCellPosition(
        currentTable.atoms.cellSelection.get(),
      );
      if (!focusedCell || !getIsSelectableColumnId(focusedCell.columnId))
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, [contenteditable="true"], [data-slot="data-grid-header-cell"]',
        )
      ) {
        return;
      }
      event.preventDefault();
      currentTable
        .pasteCells({
          clipboard: {
            text: clipboardData.getData('text/plain'),
            html: clipboardData.getData('text/html'),
          },
        })
        .catch(() => undefined);
    },
    [getIsSelectableColumnId, propsRef, tableRef],
  );

  React.useEffect(() => {
    const dataGridElement = dataGridRef.current;
    if (!dataGridElement) return;

    dataGridElement.addEventListener('keydown', onDataGridKeyDown);
    dataGridElement.addEventListener('paste', onDataGridPaste);
    return () => {
      dataGridElement.removeEventListener('keydown', onDataGridKeyDown);
      dataGridElement.removeEventListener('paste', onDataGridPaste);
    };
  }, [onDataGridKeyDown, onDataGridPaste, dataGridRef]);
}

type UseDataGridKeyboardParams<TData extends RowData> = {
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
  rowVirtualizerRef: React.RefObject<Virtualizer<
    HTMLDivElement,
    Element
  > | null>;
  propsRef: React.RefObject<
    Pick<
      TableOptions<DataGridFeatures, TData>,
      'enableRowDeletion' | 'enablePaste' | 'createRowForAddAction' | 'readOnly'
    >
  >;
  getIsSelectableColumnId: (columnId: string) => boolean;
  getNavigableColumnIds: () => string[];
  runAddRowAction: (
    trigger: CreateRowDetails,
    columnId: string | undefined,
  ) => Promise<void>;
  focusEntryCell: () => boolean;
  focusColumnHeader: (columnId: string) => boolean;
  onColumnHeaderKeyDown: (event: KeyboardEvent, columnId: string) => boolean;
  skipDataGridTabStop: () => void;
};

export { useDataGridKeyboard };
