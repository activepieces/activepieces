import { isNil } from '@activepieces/core-utils';
import {
  assignPrototypeAPIs,
  assignTableAPIs,
  type RowData,
  type TableFeature,
} from '@tanstack/react-table';

import type {
  AddRowsOptions,
  CellPosition,
  CellUpdate,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  IndexedRow,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type {
  DataGridCellInstance,
  DataGridInstance,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';
import {
  type DataGridHistoryEntry,
  HistoryDirection,
} from '@/components/custom/data-grid/lib/features/data-grid-history-entries';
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
      table_updateCells: {
        fn: (updates: CellUpdate[]) =>
          dataGridCellUpdates.updateEditableCells(instance, updates),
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
      table_undo: {
        fn: () => {
          endLastHistoryEntryAfterCommit(instance);
          instance.options.onUndo?.(instance);
        },
      },
      table_redo: {
        fn: () => {
          endLastHistoryEntryAfterCommit(instance);
          instance.options.onRedo?.(instance);
        },
      },
      table_applyHistoryEntry: {
        fn: ({ entry, direction }: ApplyHistoryEntryParams) => {
          const isUndo = direction === HistoryDirection.UNDO;
          dataGridCellUpdates.runWithReason(
            instance,
            isUndo ? 'undo' : 'redo',
            () => applyHistoryEntry(instance, entry, isUndo),
          );
        },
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

function endLastHistoryEntryAfterCommit(table: DataGridInstance) {
  dataGridCellUpdates.commitCellUpdates(
    table,
    dataGridCellUpdateStore.getCellUpdateStore(table),
  );
  dataGridCellUpdateStore.endLastHistoryEntry(table);
}

function applyHistoryEntry(
  table: DataGridInstance,
  entry: DataGridHistoryEntry,
  isUndo: boolean,
) {
  const store = dataGridCellUpdateStore.getCellUpdateStore(table);
  dataGridCellUpdateStore.endLastHistoryEntry(table);
  sendUndoRedoChangesForRowsNotShown({ table, store, entry, isUndo });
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
      { addsHistoryEntry: false },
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
    return rows.filter(({ row, index }) =>
      isNil(
        dataGridCellUpdateStore.findRow({
          table,
          data,
          rowId: table.getRowId(row, index),
        }),
      ),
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
  restoreCellSelection({ table, store, entry });
}

function restoreCellSelection({
  table,
  store,
  entry,
}: {
  table: DataGridInstance;
  store: CellUpdateStore;
  entry: DataGridHistoryEntry;
}) {
  const data = dataGridCellUpdateStore.getCurrentData(table, store);
  const isShown = (rowId: string) =>
    !isNil(dataGridCellUpdateStore.findRow({ table, data, rowId }));
  table.setCellSelection(
    entry.cellSelectionBefore.filter(
      (range) => isShown(range.anchorRowId) && isShown(range.focusRowId),
    ),
  );
}

function sendUndoRedoChangesForRowsNotShown({
  table,
  store,
  entry,
  isUndo,
}: {
  table: DataGridInstance;
  store: CellUpdateStore;
  entry: DataGridHistoryEntry;
  isUndo: boolean;
}) {
  const data = dataGridCellUpdateStore.getCurrentData(table, store);
  const isNotShown = (rowId: string) =>
    isNil(dataGridCellUpdateStore.findRow({ table, data, rowId }));
  const rowsToRemove = isUndo ? entry.addedRows : entry.removedRows;
  const removedRows = rowsToRemove
    .filter(({ row, index }) => isNotShown(table.getRowId(row, index)))
    .map(({ row }) => row);
  const removedRowIds = new Set(
    rowsToRemove.map(({ row, index }) => table.getRowId(row, index)),
  );
  const changes = entry.changes
    .filter(({ rowId }) => isNotShown(rowId) && !removedRowIds.has(rowId))
    .map((change) =>
      isUndo
        ? {
            ...change,
            previousValue: change.newValue,
            newValue: change.previousValue,
          }
        : change,
    );
  if (changes.length === 0 && removedRows.length === 0) {
    return;
  }
  table.options.onDataChange?.([...data], {
    reason: isUndo ? 'undo' : 'redo',
    changes,
    addedRows: [],
    removedRows,
    historyEntry: null,
    mergesIntoLastEntry: false,
  });
}

type ApplyHistoryEntryParams = {
  entry: DataGridHistoryEntry;
  direction: HistoryDirection;
};

export { dataGridDataFeature };
