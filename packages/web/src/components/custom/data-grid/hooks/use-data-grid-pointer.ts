import type { RowData, Table } from '@tanstack/react-table';
import * as React from 'react';

import { dataGridDom } from '@/components/custom/data-grid/lib/data-grid-dom';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type { CellPosition } from '@/components/custom/data-grid/lib/data-grid-types';

function useDataGridPointer<TData extends RowData>({
  table,
  tableRef,
  dataGridRef,
  getFocusedCell,
  selectRange,
  focusCell,
  focusCellElement,
}: UseDataGridPointerParams<TData>) {
  const startEditing = React.useCallback(
    (rowId: string, columnId: string) => {
      const cellsByColumnId = tableRef.current
        ?.getCoreRowModel()
        .rowsById[rowId]?.getAllCellsByColumnId();
      cellsByColumnId?.[columnId]?.startEditing();
    },
    [tableRef],
  );

  const blurCell = React.useCallback(() => {
    if (
      tableRef.current?.getEditingCell() &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }

    tableRef.current?.resetCellSelection(true);
    tableRef.current?.setEditingCell(null);
  }, [tableRef]);

  const onCellClick = React.useCallback(
    (rowId: string, columnId: string, event: React.MouseEvent) => {
      if (event.button === 2) return;

      const currentTable = tableRef.current;
      if (!currentTable) return;

      const ranges = currentTable.atoms.cellSelection.get();
      const currentFocused = dataGridSelection.getFocusedCellPosition(ranges);

      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        currentTable.selectCellRange(
          {
            anchorRowId: rowId,
            anchorColumnId: columnId,
            focusRowId: rowId,
            focusColumnId: columnId,
          },
          {
            mode: currentTable.getIsCellSelected(rowId, columnId)
              ? 'exclude'
              : 'include',
          },
        );
        currentTable.setEditingCell(null);
        focusCellElement({ rowId, columnId });
        return;
      }

      if (event.shiftKey && currentFocused) {
        event.preventDefault();
        currentTable.extendCellSelectionTo({ rowId, columnId });
        focusCellElement(currentFocused, false);
        return;
      }

      if (columnId !== 'select') currentTable.clearRowSelection();

      focusCell(rowId, columnId);
      startEditing(rowId, columnId);
    },
    [focusCell, focusCellElement, startEditing, tableRef],
  );

  const onCellDoubleClick = React.useCallback(
    (rowId: string, columnId: string) => {
      startEditing(rowId, columnId);
    },
    [startEditing],
  );

  const onCellMouseDown = React.useCallback(
    (rowId: string, columnId: string, event: React.MouseEvent) => {
      if (event.button !== 0) return;

      event.preventDefault();

      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
        tableRef.current?.startCellDrag({ rowId, columnId });
      }
    },
    [tableRef],
  );

  const onCellMouseEnter = React.useCallback(
    (rowId: string, columnId: string) => {
      const dragStartCell = tableRef.current?.getCellDragAnchor();
      if (!dragStartCell) return;

      const currentFocused = getFocusedCell();
      if (
        currentFocused?.rowId !== dragStartCell.rowId ||
        currentFocused?.columnId !== dragStartCell.columnId
      ) {
        tableRef.current?.setEditingCell(null);
        focusCellElement(dragStartCell, false);
      }

      selectRange(dragStartCell, { rowId, columnId });
    },
    [selectRange, getFocusedCell, focusCellElement, tableRef],
  );

  const onCellMouseUp = React.useCallback(() => {
    tableRef.current?.endCellDrag();
  }, [tableRef]);

  const onCellContextMenu = React.useCallback(
    (rowId: string, columnId: string, event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      const currentTable = tableRef.current;
      if (!currentTable) return;
      if (!currentTable.getIsCellSelected(rowId, columnId)) {
        currentTable.setFocusedCell(rowId, columnId);
      }
      currentTable.openContextMenu({ x: event.clientX, y: event.clientY });
    },
    [tableRef],
  );

  const dataGridBodyEventHandlers = React.useMemo<
    React.ComponentProps<'div'>
  >(() => {
    let hoveredCellKey: string | null = null;

    function getEventCell(event: React.SyntheticEvent) {
      const container = dataGridRef.current;
      const target = event.target;
      if (!container || !(target instanceof Element)) return null;
      if (!container.contains(target)) return null;

      const cellElement = target.closest<HTMLElement>(
        '[data-slot="data-grid-cell"]:not([data-non-selectable])',
      );
      if (!cellElement) return null;

      const { rowId, columnId } = cellElement.dataset;
      if (!rowId || !columnId) return null;

      const editingCell = tableRef.current?.getEditingCell();
      if (editingCell?.rowId === rowId && editingCell.columnId === columnId) {
        return null;
      }
      return { rowId, columnId };
    }

    function getPressedCell(event: React.MouseEvent<HTMLElement>) {
      if (dataGridDom.getIsEventOnScrollbar(event)) return null;
      return getEventCell(event);
    }

    return {
      onClick: (event) => {
        const cell = getPressedCell(event);
        if (!cell) return;
        event.preventDefault();
        onCellClick(cell.rowId, cell.columnId, event);
      },
      onDoubleClick: (event) => {
        const cell = getPressedCell(event);
        if (!cell) return;
        event.preventDefault();
        onCellDoubleClick(cell.rowId, cell.columnId);
      },
      onMouseDown: (event) => {
        const cell = getPressedCell(event);
        if (cell) onCellMouseDown(cell.rowId, cell.columnId, event);
      },
      onMouseOver: (event) => {
        const cell = getEventCell(event);
        const cellKey = cell
          ? dataGridSelection.getCellKey(cell.rowId, cell.columnId)
          : null;
        if (cellKey === hoveredCellKey) return;
        hoveredCellKey = cellKey;
        if (cell) onCellMouseEnter(cell.rowId, cell.columnId);
      },
      onMouseLeave: () => {
        hoveredCellKey = null;
      },
      onMouseUp: (event) => {
        if (getEventCell(event)) onCellMouseUp();
      },
      onContextMenu: (event) => {
        const cell = getEventCell(event);
        if (cell) onCellContextMenu(cell.rowId, cell.columnId, event);
      },
    };
  }, [
    onCellClick,
    onCellDoubleClick,
    onCellMouseDown,
    onCellMouseEnter,
    onCellMouseUp,
    onCellContextMenu,
    dataGridRef,
    tableRef,
  ]);

  React.useEffect(() => {
    function onOutsideClick(event: MouseEvent) {
      if (event.button === 2) {
        return;
      }

      if (
        dataGridRef.current &&
        !dataGridRef.current.contains(event.target as Node)
      ) {
        const elements = document.elementsFromPoint(
          event.clientX,
          event.clientY,
        );

        const isInsidePopover = elements.some((element) =>
          dataGridDom.getIsInPopover(element),
        );

        if (!isInsidePopover) {
          const hasSelections =
            tableRef.current?.getHasCellRangeSelection() ||
            tableRef.current?.getHasRowSelection();
          blurCell();
          if (hasSelections) tableRef.current?.clearSelection();
        }
      }
    }

    document.addEventListener('mousedown', onOutsideClick);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
    };
  }, [blurCell, dataGridRef, tableRef]);

  React.useEffect(() => {
    function onSelectStart(event: Event) {
      event.preventDefault();
    }

    function onContextMenu(event: Event) {
      event.preventDefault();
    }

    function onCleanup() {
      document.removeEventListener('selectstart', onSelectStart);
      document.removeEventListener('contextmenu', onContextMenu);
      document.body.style.userSelect = '';
    }

    const subscription = table.atoms.cellDragAnchor.subscribe(() => {
      if (table.atoms.cellDragAnchor.get()) {
        document.addEventListener('selectstart', onSelectStart);
        document.addEventListener('contextmenu', onContextMenu);
        document.body.style.userSelect = 'none';
      } else {
        onCleanup();
      }
    });

    return () => {
      onCleanup();
      subscription.unsubscribe();
    };
  }, [table]);

  return dataGridBodyEventHandlers;
}

type UseDataGridPointerParams<TData extends RowData> = {
  table: Table<DataGridFeatures, TData>;
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
  getFocusedCell: () => CellPosition | null;
  selectRange: (start: CellPosition, end: CellPosition) => void;
  focusCell: (rowId: string, columnId: string) => void;
  focusCellElement: (cell: CellPosition, shouldScroll?: boolean) => void;
};

export { useDataGridPointer };
