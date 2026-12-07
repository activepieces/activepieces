import { makeObjectMap } from '@tanstack/react-table';

import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { dataGridRowModels } from '@/components/custom/data-grid/lib/data-grid-row-models';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  RowValues,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';

function subscribeCell(
  table: DataGridInstance,
  rowId: string,
  columnId: string,
  listener: () => void,
) {
  const { listeners } = dataGridCellUpdateStore.getCellUpdateStore(table);

  let rowListeners = listeners.get(rowId);
  if (!rowListeners) {
    rowListeners = new Map();
    listeners.set(rowId, rowListeners);
  }
  let cellListeners = rowListeners.get(columnId);
  if (!cellListeners) {
    cellListeners = new Set();
    rowListeners.set(columnId, cellListeners);
  }
  cellListeners.add(listener);
  return () => {
    cellListeners.delete(listener);
    if (cellListeners.size > 0) return;
    rowListeners.delete(columnId);
    if (rowListeners.size === 0) listeners.delete(rowId);
  };
}

const dependentColumnIdsCache = new WeakMap<object, string[]>();

function getDependentColumnIds(table: DataGridInstance) {
  const columns = table.getAllLeafColumns();
  let columnIds = dependentColumnIdsCache.get(columns);
  if (!columnIds) {
    columnIds = [];
    for (const column of columns) {
      const { accessorKey } = column.columnDef as { accessorKey?: unknown };
      if (
        accessorKey !== column.id ||
        dataGridColumnLayout.getHasCustomCellContent(column)
      ) {
        columnIds.push(column.id);
      }
    }
    dependentColumnIdsCache.set(columns, columnIds);
  }
  return columnIds;
}

function applyRowValues(
  table: DataGridInstance,
  store: CellUpdateStore,
  rows: Map<string, RowValues>,
) {
  const coreRowsById = table.getCoreRowModel().rowsById;
  const shownRowsById = table.getRowModel().rowsById;
  let dependentColumnIds: string[] | undefined;

  for (const [rowId, values] of rows) {
    const row = coreRowsById[rowId];
    if (!row) continue;

    const current = row.original as RowValues;
    const rowListeners = store.listeners.get(rowId);
    let copy: RowValues | null = null;

    if (rowListeners) {
      for (const columnId in values) {
        const value = values[columnId];
        if (Object.is(current[columnId], value)) continue;
        copy ??= getRowCopy(store, rowId, current);
        copy[columnId] = value;
        const cellListeners = rowListeners.get(columnId);
        if (cellListeners) store.notify.add(cellListeners);
      }
      if (!copy) continue;
      dependentColumnIds ??= getDependentColumnIds(table);
      for (const dependentColumnId of dependentColumnIds) {
        const cellListeners = rowListeners.get(dependentColumnId);
        if (cellListeners) store.notify.add(cellListeners);
      }
    } else {
      copy = Object.assign(getRowCopy(store, rowId, current), values);
    }

    const shownRow = shownRowsById[rowId];
    for (const target of shownRow && shownRow !== row
      ? [row, shownRow]
      : [row]) {
      target.original = copy;
      dataGridRowModels.patchedRows.add(target);
      if (getHasKeys(target._valuesCache)) {
        target._valuesCache = makeObjectMap();
      }
      if (getHasKeys(target._uniqueValuesCache)) {
        target._uniqueValuesCache = makeObjectMap();
      }
    }
  }
}

function getRowCopy(store: CellUpdateStore, rowId: string, current: RowValues) {
  const shown = store.copies.get(rowId);
  const copy = { ...current };
  store.copies.set(rowId, {
    base: shown && current === shown.copy ? shown.base : current,
    copy,
  });
  store.pending.add(rowId);
  return copy;
}

function getHasKeys(object: object) {
  for (const _ in object) return true;
  return false;
}

function notifyCells(store: CellUpdateStore) {
  const notify = [...store.notify];
  store.notify.clear();
  for (const cellListeners of notify) {
    for (const listener of cellListeners) listener();
  }
}

export const dataGridRowValues = {
  subscribeCell,
  applyRowValues,
  notifyCells,
};
