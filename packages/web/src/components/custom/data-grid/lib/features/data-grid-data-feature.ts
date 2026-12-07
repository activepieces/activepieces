import {
  assignPrototypeAPIs,
  assignTableAPIs,
  type RowData,
  type TableFeature,
} from '@tanstack/react-table';

import type {
  AddRowsOptions,
  CellPosition,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  HistoryEntry,
  IndexedRow,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type {
  DataGridCellInstance,
  DataGridInstance,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';
import { dataGridRowValues } from '@/components/custom/data-grid/lib/features/data-grid-row-values';
import { dataGridRows } from '@/components/custom/data-grid/lib/features/data-grid-rows';

const dataGridDataFeature: TableFeature = {
  constructTableAPIs: (table) => {
    const instance = dataGridFeatureUtils.asDataGrid(table);

    assignTableAPIs('dataGridDataFeature', table, {
      table_commitCellUpdates: {
        fn: () =>
          dataGridCellUpdates.commitCellUpdates(
            instance,
            dataGridCellUpdateStore.getCellUpdateStore(instance),
          ),
      },
      table_subscribeCell: {
        fn: (rowId: string, columnId: string, listener: () => void) =>
          dataGridRowValues.subscribeCell(instance, rowId, columnId, listener),
      },
      table_clearCells: {
        fn: (cells: CellPosition[]) =>
          dataGridCellUpdates.updateEditableCells(
            instance,
            cells.map(({ rowId, columnId }) => ({
              rowId,
              columnId,
              value: dataGridCellUpdates.getEmptyValueForColumn(
                instance,
                columnId,
              ),
            })),
          ),
      },
      table_addRows: {
        fn: (rows: RowData[], options?: AddRowsOptions) =>
          dataGridCellUpdates.runWithReason(instance, 'add-rows', () =>
            dataGridRows.addRows(instance, rows, options),
          ),
      },
      table_deleteRows: {
        fn: (rowIds: string[]) =>
          dataGridCellUpdates.runWithReason(instance, 'delete-rows', () =>
            dataGridRows.deleteRows(instance, rowIds),
          ),
      },
      table_replaceRows: {
        fn: (rowsById: Map<string, RowData>) =>
          dataGridRows.replaceRows(instance, rowsById),
      },
      table_undo: {
        fn: () =>
          dataGridCellUpdates.runWithReason(instance, 'undo', () =>
            undo(instance),
          ),
      },
      table_redo: {
        fn: () =>
          dataGridCellUpdates.runWithReason(instance, 'redo', () =>
            redo(instance),
          ),
      },
    });
  },
  assignCellPrototype: (prototype, table) => {
    assignPrototypeAPIs('dataGridDataFeature', prototype, table, {
      cell_setValue: {
        fn: (cell: DataGridCellInstance, value: unknown) =>
          dataGridCellUpdates.updateEditableCells(cell.table, {
            rowId: cell.row.id,
            columnId: cell.column.id,
            value,
          }),
      },
    });
  },
};

function undo(table: DataGridInstance) {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  const entry = store.undoStack.pop();
  if (!entry) return 0;
  const count = applyHistoryEntry(table, store, entry, true);
  store.redoStack.push(entry);
  store.isLastEntryEnded = true;
  return count;
}

function applyHistoryEntry(
  table: DataGridInstance,
  store: CellUpdateStore,
  entry: HistoryEntry,
  isUndo: boolean,
) {
  const collectRowIds = (rows: IndexedRow[]) =>
    rows.map(({ row, index }) => table.getRowId(row, index));
  const addedRowIds = new Set(collectRowIds(entry.addedRows));
  const applyCells = () =>
    dataGridCellUpdates.updateCells(
      table,
      entry.changes
        .filter(({ rowId }) => !addedRowIds.has(rowId))
        .map(({ rowId, columnId, previousValue, newValue }) => ({
          rowId,
          columnId,
          value: isUndo ? previousValue : newValue,
        })),
      { history: false },
    );
  const withNewValues = (rows: IndexedRow[]) =>
    rows.map(({ row, index }) => {
      const rowId = table.getRowId(row, index);
      const values = Object.fromEntries(
        entry.changes
          .filter((change) => change.rowId === rowId)
          .map(({ columnId, newValue }) => [columnId, newValue]),
      );
      return { row: Object.assign({}, row, values), index };
    });
  const getMissingRows = (rows: IndexedRow[]) => {
    const data = dataGridCellUpdateStore.getCurrentData(table, store);
    return rows.filter(
      ({ row, index }) =>
        dataGridCellUpdateStore.getDataIndex(
          table,
          data,
          table.getRowId(row, index),
        ) === -1,
    );
  };
  const applyRows = () =>
    isUndo
      ? dataGridRows.applyRowChanges(
          table,
          store,
          getMissingRows(entry.removedRows),
          collectRowIds(entry.addedRows),
          false,
        )
      : dataGridRows.applyRowChanges(
          table,
          store,
          withNewValues(getMissingRows(entry.addedRows)),
          collectRowIds(entry.removedRows),
          false,
        );

  if (isUndo) {
    applyCells();
    applyRows();
  } else {
    applyRows();
    applyCells();
  }
  return (
    entry.changes.length + entry.addedRows.length + entry.removedRows.length
  );
}

function redo(table: DataGridInstance) {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  const entry = store.redoStack.pop();
  if (!entry) return 0;
  const count = applyHistoryEntry(table, store, entry, false);
  store.undoStack.push(entry);
  store.isLastEntryEnded = true;
  return count;
}

export { dataGridDataFeature };
