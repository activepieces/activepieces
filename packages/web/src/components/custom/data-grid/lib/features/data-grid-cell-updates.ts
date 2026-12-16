import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import type {
  CellChange,
  CellUpdate,
  DataChangeReason,
  UpdateCellsOptions,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  RowValues,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridHistoryEntries } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';
import { dataGridRowValues } from '@/components/custom/data-grid/lib/features/data-grid-row-values';

function updateEditableCells(
  table: DataGridInstance,
  updates: CellUpdate | CellUpdate[],
) {
  const updateArray = Array.isArray(updates) ? updates : [updates];
  runWithReason(table, 'edit', () =>
    updateCells(
      table,
      updateArray.filter(({ columnId }) => getCanEditCell(table, columnId)),
    ),
  );
}

function runWithReason<T>(
  table: DataGridInstance,
  reason: DataChangeReason,
  fn: () => T,
): T {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  if (store.reason) return fn();
  commitCellUpdates(table, store);
  store.reason = reason;
  try {
    return fn();
  } finally {
    store.reason = null;
  }
}

function commitCellUpdates(table: DataGridInstance, store: CellUpdateStore) {
  dataGridRowValues.notifyCells(store);
  if (store.pending.size === 0) {
    store.recordedCells.clear();
    return;
  }

  const data = dataGridCellUpdateStore.getCurrentData(table, store);
  const nextData = [...data];
  const changes: CellChange[] = [];
  const recordedChanges: CellChange[] = [];
  for (const rowId of store.pending) {
    const shown = store.copies.get(rowId);
    const foundRow = dataGridCellUpdateStore.findRow({ table, data, rowId });
    if (!shown || !foundRow) continue;
    const { index } = foundRow;
    const base = shown.base as RowValues;
    const dataRow = foundRow.row as RowValues;
    const recordedColumnIds = store.recordedCells.get(rowId);
    const isSameBase = shown.base === dataRow;
    const nextRow = isSameBase ? shown.copy : { ...dataRow };
    let isRowChanged = false;
    for (const columnId in shown.copy) {
      const newValue = shown.copy[columnId];
      if (Object.is(newValue, base[columnId])) continue;
      if (!isSameBase) nextRow[columnId] = newValue;
      if (Object.is(newValue, dataRow[columnId])) continue;
      const change = {
        rowId,
        columnId,
        previousValue: dataRow[columnId],
        newValue,
      };
      changes.push(change);
      if (recordedColumnIds?.has(columnId)) recordedChanges.push(change);
      isRowChanged = true;
    }
    if (isRowChanged) nextData[index] = nextRow;
  }
  store.pending.clear();
  store.copies.clear();
  store.recordedCells.clear();
  if (changes.length === 0) return;

  dataGridCellUpdateStore.reportDataChange(table, store, nextData, {
    changes,
    addedRows: [],
    removedRows: [],
    historyEntry:
      recordedChanges.length > 0
        ? dataGridHistoryEntries.createEntry({
            changes: recordedChanges,
            addedRows: [],
            removedRows: [],
            cellSelectionBefore: table.atoms.cellSelection.get(),
            editingCell: table.atoms.editingCell.get(),
          })
        : null,
  });
}

function getCanEditCell(table: DataGridInstance, columnId: string) {
  const column = table.getAllFlatColumnsById()[columnId];
  return column ? column.getCanEdit() : !table.options.readOnly;
}

function getEmptyValueForColumn(table: DataGridInstance, columnId: string) {
  const column = table.getAllFlatColumnsById()[columnId];
  return dataGridCellValues.getEmptyCellValue(column?.columnDef.meta);
}

function updateCells(
  table: DataGridInstance,
  updates: CellUpdate[],
  options?: UpdateCellsOptions,
) {
  if (updates.length === 0) return;
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);

  if (options?.addsHistoryEntry ?? true) {
    for (const update of updates) {
      let columnIds = store.recordedCells.get(update.rowId);
      if (!columnIds) {
        columnIds = new Set();
        store.recordedCells.set(update.rowId, columnIds);
      }
      columnIds.add(update.columnId);
    }
  }

  dataGridRowValues.notifyCells(store);
  dataGridRowValues.applyRowValues(table, store, groupUpdatesByRow(updates));
  commitCellUpdates(table, store);
}

function groupUpdatesByRow(updates: CellUpdate[]) {
  const rows = new Map<string, RowValues>();
  for (const update of updates) {
    let values = rows.get(update.rowId);
    if (!values) {
      values = {};
      rows.set(update.rowId, values);
    }
    values[update.columnId] = update.value;
  }
  return rows;
}

export const dataGridCellUpdates = {
  updateEditableCells,
  runWithReason,
  commitCellUpdates,
  updateCells,
  getCanEditCell,
  getEmptyValueForColumn,
};
