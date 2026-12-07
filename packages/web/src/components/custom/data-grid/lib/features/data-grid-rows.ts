import { type RowData } from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { dataGridRowModels } from '@/components/custom/data-grid/lib/data-grid-row-models';
import type { AddRowsOptions } from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  HistoryEntry,
  IndexedRow,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridHistoryEntries } from '@/components/custom/data-grid/lib/features/data-grid-history';

function addRows(
  table: DataGridInstance,
  rows: readonly RowData[],
  { afterRowId }: AddRowsOptions = {},
) {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  const data = dataGridCellUpdateStore.getCurrentData(table, store);

  let index = data.length;
  if (afterRowId !== undefined) {
    const anchorIndex = dataGridCellUpdateStore.getDataIndex(
      table,
      data,
      afterRowId,
    );
    if (anchorIndex !== -1) {
      index = anchorIndex + 1;
    }
  }

  return applyRowChanges(
    table,
    store,
    rows.map((row, offset) => ({ row, index: index + offset })),
    [],
  ).map(({ row, index: rowIndex }) => table.getRowId(row, rowIndex));
}

function applyRowChanges(
  table: DataGridInstance,
  store: CellUpdateStore,
  inserts: readonly IndexedRow[],
  removedRowIds: readonly string[],
  history = true,
) {
  dataGridCellUpdates.commitCellUpdates(table, store);
  const data = dataGridCellUpdateStore.getCurrentData(table, store);

  const removedRows: IndexedRow[] = [];
  for (const rowId of removedRowIds) {
    const index = dataGridCellUpdateStore.getDataIndex(table, data, rowId);
    const row = data[index];
    if (index !== -1 && row !== undefined) removedRows.push({ row, index });
  }
  removedRows.sort((a, b) => a.index - b.index);

  let remaining: RowData[] = [...data];
  if (removedRows.length > 0) {
    const removedIndexes = new Set(removedRows.map(({ index }) => index));
    remaining = data.filter((_, index) => !removedIndexes.has(index));
  }

  const addedRows: IndexedRow[] = inserts
    .map(({ row, index }) => ({
      row,
      index: Math.max(0, index),
    }))
    .sort((a, b) => a.index - b.index);
  const nextData: RowData[] = [];
  let insertAt = 0;
  for (let index = 0; index <= remaining.length; index++) {
    while (insertAt < addedRows.length) {
      const insert = addedRows[insertAt];
      if (!insert || insert.index > nextData.length) break;
      insert.index = nextData.length;
      nextData.push(insert.row);
      insertAt++;
    }
    if (index < remaining.length) nextData.push(remaining[index] as RowData);
  }
  for (; insertAt < addedRows.length; insertAt++) {
    const insert = addedRows[insertAt];
    if (!insert) continue;
    insert.index = nextData.length;
    nextData.push(insert.row);
  }

  if (addedRows.length === 0 && removedRows.length === 0) return addedRows;
  dataGridRowModels.rowChangeHints.set(nextData, {
    from: data,
    removedIndexes: removedRows.map(({ index }) => index),
    insertedIndexes: addedRows.map(({ index }) => index),
  });
  dataGridCellUpdateStore.reportDataChange(table, store, nextData, {
    changes: [],
    addedRows: addedRows.map(({ row }) => row),
    removedRows: removedRows.map(({ row }) => row),
  });
  if (history) {
    dataGridHistoryEntries.addHistoryEntry(table, store, {
      changes: [],
      addedRows,
      removedRows,
      timestamp: Date.now(),
    });
    store.isLastEntryEnded = true;
  }
  return addedRows;
}

function deleteRows(table: DataGridInstance, rowIds: string[]) {
  if (rowIds.length === 0) return;

  const rowIdSet = new Set(rowIds);
  const rows = table.getRowModel().rows;
  const deletedRows: typeof rows = [];
  let firstDeletedIndex = -1;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (!row || !rowIdSet.has(row.id)) continue;
    if (firstDeletedIndex === -1) firstDeletedIndex = index;
    deletedRows.push(row);
  }
  if (firstDeletedIndex === -1) return;

  let nextFocusedRow = rows[firstDeletedIndex - 1];
  for (let index = firstDeletedIndex + 1; index < rows.length; index++) {
    const row = rows[index];
    if (row && !rowIdSet.has(row.id)) {
      nextFocusedRow = row;
      break;
    }
  }
  const focusedColumn = table.getFocusedCell()?.column;
  const focusedColumnId =
    focusedColumn && !dataGridColumnLayout.getIsSelectableColumn(focusedColumn)
      ? table
          .getVisibleLeafColumns()
          .find(dataGridColumnLayout.getIsSelectableColumn)?.id
      : focusedColumn?.id;

  applyRowChanges(
    table,
    dataGridCellUpdateStore.getCellUpdateStore(table),
    [],
    deletedRows.map((row) => row.id),
  );

  table.setEditingCell(null);
  table.resetRowSelection(true);
  if (nextFocusedRow && focusedColumnId) {
    table.setFocusedCell(nextFocusedRow.id, focusedColumnId);
    table.options.onCellFocus?.({
      rowId: nextFocusedRow.id,
      columnId: focusedColumnId,
    });
  } else {
    table.resetCellSelection(true);
  }
}

function replaceRows(table: DataGridInstance, rowsById: Map<string, RowData>) {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  const toRowId = (rowId: string) => {
    const row = rowsById.get(rowId);
    return row === undefined ? rowId : table.getRowId(row, 0);
  };
  const replaceIndexedRow = ({ row, index }: IndexedRow) => ({
    row: rowsById.get(table.getRowId(row, index)) ?? row,
    index,
  });
  const replaceEntry = (entry: HistoryEntry) => ({
    ...entry,
    changes: entry.changes.map((change) => ({
      ...change,
      rowId: toRowId(change.rowId),
    })),
    addedRows: entry.addedRows.map(replaceIndexedRow),
    removedRows: entry.removedRows.map(replaceIndexedRow),
  });
  store.undoStack = store.undoStack.map(replaceEntry);
  store.redoStack = store.redoStack.map(replaceEntry);

  dataGridCellUpdates.commitCellUpdates(table, store);
  const data = dataGridCellUpdateStore.getCurrentData(table, store);
  const nextData = data.map(
    (row, index) => rowsById.get(table.getRowId(row, index)) ?? row,
  );
  if (nextData.every((row, index) => row === data[index])) return;
  dataGridCellUpdateStore.reportDataChange(table, store, nextData, {
    changes: [],
    addedRows: [],
    removedRows: [],
  });
}

export const dataGridRows = {
  addRows,
  applyRowChanges,
  deleteRows,
  replaceRows,
};
