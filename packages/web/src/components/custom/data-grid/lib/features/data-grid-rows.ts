import { type RowData } from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { dataGridRowModels } from '@/components/custom/data-grid/lib/data-grid-row-models';
import type { AddRowsOptions } from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  IndexedRow,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridHistoryEntries } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

function addRows(
  table: DataGridInstance,
  rows: readonly RowData[],
  { afterRowId }: AddRowsOptions = {},
) {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  const data = dataGridCellUpdateStore.getCurrentData(table, store);

  let index = data.length;
  if (afterRowId !== undefined) {
    const anchorRow = dataGridCellUpdateStore.findRow({
      table,
      data,
      rowId: afterRowId,
    });
    if (anchorRow) {
      index = anchorRow.index + 1;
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
  addsHistoryEntry = true,
) {
  dataGridCellUpdates.commitCellUpdates(table, store);
  const data = dataGridCellUpdateStore.getCurrentData(table, store);

  const removedRows: IndexedRow[] = [];
  for (const rowId of removedRowIds) {
    const removedRow = dataGridCellUpdateStore.findRow({ table, data, rowId });
    if (removedRow) removedRows.push(removedRow);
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
    historyEntry: addsHistoryEntry
      ? dataGridHistoryEntries.createEntry({
          changes: [],
          addedRows,
          removedRows,
          cellSelectionBefore: table.atoms.cellSelection.get(),
        })
      : null,
  });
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
      ? dataGridColumnLayout
          .getColumnsInScreenOrder(table)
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

export const dataGridRows = {
  addRows,
  applyRowChanges,
  deleteRows,
};
