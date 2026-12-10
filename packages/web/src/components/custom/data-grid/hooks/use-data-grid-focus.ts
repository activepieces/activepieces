import type { RowData, Table } from '@tanstack/react-table';
import type { Virtualizer } from '@tanstack/react-virtual';
import * as React from 'react';

import { dataGridDom } from '@/components/custom/data-grid/lib/data-grid-dom';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type { CellPosition } from '@/components/custom/data-grid/lib/data-grid-types';

const VIEWPORT_OFFSET = 1;

function useDataGridFocus<TData extends RowData>({
  tableRef,
  dataGridRef,
  headerRef,
  rowMapRef,
  rowVirtualizerRef,
  columnVirtualizerRef,
  pendingFocusRef,
  lastFocusedCellRef,
  getColumnIds,
  getNavigableColumnIds,
}: UseDataGridFocusParams<TData>) {
  const revealCell = React.useCallback(
    (
      cell: CellPosition,
      {
        shouldFocus,
        shouldScroll,
      }: { shouldFocus: boolean; shouldScroll: boolean },
    ) => {
      const currentTable = tableRef.current;
      const container = dataGridRef.current;
      if (!currentTable || !container) return false;

      const rowIndex = dataGridSelection.getRowDisplayIndex(
        currentTable,
        cell.rowId,
      );
      if (rowIndex === -1) return false;

      if (shouldScroll) {
        rowVirtualizerRef.current?.scrollToIndex(rowIndex, { align: 'auto' });
      }

      const cellElement = dataGridDom.getCellElement(
        container,
        cell.rowId,
        cell.columnId,
      );
      if (!cellElement) {
        const centerIndex = currentTable
          .getCenterVisibleLeafColumns()
          .findIndex((column) => column.id === cell.columnId);
        if (shouldScroll && centerIndex !== -1) {
          columnVirtualizerRef.current?.scrollToIndex(centerIndex, {
            align: 'auto',
          });
        }
        return false;
      }

      if (shouldScroll) {
        dataGridDom.scrollCellIntoView({
          container,
          targetCell: cellElement,
          table: currentTable,
          viewportOffset: VIEWPORT_OFFSET,
        });
      }
      if (shouldFocus) {
        dataGridDom
          .getCellFocusTarget(cellElement)
          .focus({ preventScroll: true });
      }
      return true;
    },
    [columnVirtualizerRef, dataGridRef, rowVirtualizerRef, tableRef],
  );

  const focusCellElement = React.useCallback(
    (cell: CellPosition, shouldScroll = true) => {
      if (revealCell(cell, { shouldFocus: true, shouldScroll })) {
        pendingFocusRef.current = null;
        return;
      }

      pendingFocusRef.current = { cell, shouldScroll };
      const container = dataGridRef.current;
      if (container && document.activeElement !== container) {
        container.focus({ preventScroll: true });
      }
    },
    [revealCell, dataGridRef, pendingFocusRef],
  );

  const focusCell = React.useCallback(
    (rowId: string, columnId: string) => {
      tableRef.current?.setFocusedCell(rowId, columnId);
      tableRef.current?.setEditingCell(null);
      focusCellElement({ rowId, columnId });
    },
    [focusCellElement, tableRef],
  );

  const getFirstVisibleRowIndex = React.useCallback(() => {
    const container = dataGridRef.current;
    if (!container) return 0;

    const viewportTop =
      container.getBoundingClientRect().top +
      (headerRef.current?.getBoundingClientRect().height ?? 0);

    let firstRowIndex: number | null = null;
    for (const [rowIndex, rowElement] of rowMapRef.current) {
      if (
        rowElement.getBoundingClientRect().top >= viewportTop - 1 &&
        (firstRowIndex === null || rowIndex < firstRowIndex)
      ) {
        firstRowIndex = rowIndex;
      }
    }
    return firstRowIndex ?? 0;
  }, [dataGridRef, headerRef, rowMapRef]);

  const focusEntryCell = React.useCallback(() => {
    const currentTable = tableRef.current;
    if (!currentTable) return false;

    const lastFocusedCell = lastFocusedCellRef.current;
    if (
      lastFocusedCell &&
      currentTable.getRowModel().rowsById[lastFocusedCell.rowId] &&
      getColumnIds().includes(lastFocusedCell.columnId)
    ) {
      focusCell(lastFocusedCell.rowId, lastFocusedCell.columnId);
      return true;
    }

    const firstColumnId = getNavigableColumnIds()[0];
    const firstVisibleRowId =
      currentTable.getRowModel().rows[getFirstVisibleRowIndex()]?.id;
    if (!firstColumnId || !firstVisibleRowId) return false;
    focusCell(firstVisibleRowId, firstColumnId);
    return true;
  }, [
    getColumnIds,
    getNavigableColumnIds,
    getFirstVisibleRowIndex,
    focusCell,
    lastFocusedCellRef,
    tableRef,
  ]);

  return {
    revealCell,
    focusCellElement,
    focusCell,
    getFirstVisibleRowIndex,
    focusEntryCell,
  };
}

function useDataGridFocusEffects<TData extends RowData>({
  table,
  tableRef,
  dataGridRef,
  pendingFocusRef,
  lastFocusedCellRef,
  revealCell,
  focusCellElement,
  focusCell,
  getFirstVisibleRowIndex,
  getFocusedCell,
  getNavigableColumnIds,
}: UseDataGridFocusEffectsParams<TData>) {
  React.useEffect(() => {
    const container = dataGridRef.current;
    if (!container) return;

    let isPointerFocus = false;

    function onPointerDown() {
      isPointerFocus = true;
    }

    function onPointerUp() {
      isPointerFocus = false;
    }

    function onFocus(event: FocusEvent) {
      const wasPointerFocus = isPointerFocus;
      isPointerFocus = false;
      if (wasPointerFocus) return;

      const currentContainer = dataGridRef.current;
      const relatedTarget = event.relatedTarget;
      if (
        !currentContainer ||
        !(relatedTarget instanceof Node) ||
        currentContainer.contains(relatedTarget)
      ) {
        return;
      }

      if (tableRef.current?.getEditingCell()) return;

      const focusedCell = getFocusedCell();
      if (focusedCell) {
        focusCellElement(focusedCell);
        return;
      }

      const firstColumnId = getNavigableColumnIds()[0];
      const firstVisibleRowId =
        tableRef.current?.getRowModel().rows[getFirstVisibleRowIndex()]?.id;
      if (!firstColumnId || !firstVisibleRowId) return;

      focusCell(firstVisibleRowId, firstColumnId);
    }

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('focus', onFocus);

    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('focus', onFocus);
    };
  }, [
    getNavigableColumnIds,
    focusCell,
    focusCellElement,
    getFocusedCell,
    getFirstVisibleRowIndex,
    dataGridRef,
    tableRef,
  ]);

  React.useEffect(() => {
    function onFocusIn(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!dataGridRef.current?.contains(target)) return;

      const columnId =
        target.closest<HTMLElement>('[data-slot="data-grid-header-cell"]')
          ?.dataset.columnId ?? null;
      if (tableRef.current?.getFocusedHeaderColumnId() === columnId) return;
      tableRef.current?.setFocusedHeaderColumnId(columnId);
    }

    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [dataGridRef, tableRef]);

  React.useEffect(() => {
    const container = dataGridRef.current;
    if (!container) return;

    let rafId = 0;

    function onFocusOut(event: FocusEvent) {
      if (event.relatedTarget || tableRef.current?.getEditingCell()) return;

      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const focusedCell = getFocusedCell();
        if (!focusedCell || !document.hasFocus()) return;
        if (document.activeElement && document.activeElement !== document.body)
          return;

        focusCellElement(focusedCell, false);
      });
    }

    container.addEventListener('focusout', onFocusOut);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('focusout', onFocusOut);
    };
  }, [getFocusedCell, focusCellElement, dataGridRef, tableRef]);

  React.useEffect(() => {
    let prevFocusKey: string | null = null;
    let prevEdgeKey: string | null = null;
    lastFocusedCellRef.current =
      dataGridSelection.getFocusedCellPosition(
        table.atoms.cellSelection.get(),
      ) ?? lastFocusedCellRef.current;

    const subscription = table.atoms.cellSelection.subscribe(() => {
      const ranges = table.atoms.cellSelection.get();
      const focusedCell = dataGridSelection.getFocusedCellPosition(ranges);
      if (focusedCell) lastFocusedCellRef.current = focusedCell;
      const edgeCell = dataGridSelection.getSelectionEdgePosition(ranges);
      const focusKey = focusedCell
        ? dataGridSelection.getCellKey(focusedCell.rowId, focusedCell.columnId)
        : null;
      const edgeKey = edgeCell
        ? dataGridSelection.getCellKey(edgeCell.rowId, edgeCell.columnId)
        : null;
      const isFocusChanged = focusKey !== prevFocusKey;
      const isEdgeChanged = edgeKey !== prevEdgeKey;
      prevFocusKey = focusKey;
      prevEdgeKey = edgeKey;

      if (isFocusChanged && focusedCell) {
        if (
          table.getFocusedHeaderColumnId() === null &&
          dataGridRef.current?.contains(document.activeElement)
        ) {
          focusCellElement(focusedCell);
        }
        return;
      }

      if (
        isEdgeChanged &&
        edgeCell &&
        !table.atoms.cellDragAnchor.get() &&
        !table.getHasRowSelection()
      ) {
        revealCell(edgeCell, { shouldFocus: false, shouldScroll: true });
      }
    });

    let prevEditingCell = table.atoms.editingCell.get();
    const editingSubscription = table.atoms.editingCell.subscribe(() => {
      const editingCell = table.atoms.editingCell.get();
      const wasEditing = !!prevEditingCell;
      prevEditingCell = editingCell;
      if (!wasEditing || editingCell) return;

      const focusedCell = dataGridSelection.getFocusedCellPosition(
        table.atoms.cellSelection.get(),
      );
      if (focusedCell) focusCellElement(focusedCell, false);
    });

    return () => {
      subscription.unsubscribe();
      editingSubscription.unsubscribe();
    };
  }, [table, revealCell, focusCellElement, dataGridRef, lastFocusedCellRef]);

  React.useLayoutEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;

    const focusedCell = getFocusedCell();
    const isStale =
      !focusedCell ||
      focusedCell.rowId !== pending.cell.rowId ||
      focusedCell.columnId !== pending.cell.columnId ||
      !!tableRef.current?.getEditingCell() ||
      !dataGridRef.current?.contains(document.activeElement);

    if (
      isStale ||
      revealCell(pending.cell, {
        shouldFocus: true,
        shouldScroll: pending.shouldScroll,
      })
    ) {
      pendingFocusRef.current = null;
    }
  });
}

type UseDataGridFocusParams<TData extends RowData> = {
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
  headerRef: React.RefObject<HTMLDivElement | null>;
  rowMapRef: React.RefObject<Map<number, HTMLDivElement>>;
  rowVirtualizerRef: React.RefObject<Virtualizer<
    HTMLDivElement,
    Element
  > | null>;
  columnVirtualizerRef: React.RefObject<Virtualizer<
    HTMLDivElement,
    Element
  > | null>;
  pendingFocusRef: React.RefObject<PendingFocus | null>;
  lastFocusedCellRef: React.RefObject<CellPosition | null>;
  getColumnIds: () => string[];
  getNavigableColumnIds: () => string[];
};

type UseDataGridFocusEffectsParams<TData extends RowData> = Pick<
  ReturnType<typeof useDataGridFocus>,
  'revealCell' | 'focusCellElement' | 'focusCell' | 'getFirstVisibleRowIndex'
> & {
  table: Table<DataGridFeatures, TData>;
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
  pendingFocusRef: React.RefObject<PendingFocus | null>;
  lastFocusedCellRef: React.RefObject<CellPosition | null>;
  getFocusedCell: () => CellPosition | null;
  getNavigableColumnIds: () => string[];
};

type PendingFocus = {
  cell: CellPosition;
  shouldScroll: boolean;
};

export { useDataGridFocus, useDataGridFocusEffects };
