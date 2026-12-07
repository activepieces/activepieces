import { type RowData } from '@tanstack/react-table';

import { dataGridRowModels } from '@/components/custom/data-grid/lib/data-grid-row-models';
import type {
  CellChange,
  DataChangeDetails,
  DataChangeReason,
} from '@/components/custom/data-grid/lib/data-grid-types';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';

const cellUpdateStores = new WeakMap<object, CellUpdateStore>();

function getCellUpdateStore(table: DataGridInstance) {
  let store = cellUpdateStores.get(table);
  if (!store) {
    store = {
      listeners: new Map(),
      pending: new Set(),
      copies: new Map(),
      notify: new Set(),
      recordedCells: new Map(),
      rowIndexes: new WeakMap(),
      reason: null,
      reported: null,
      undoStack: [],
      redoStack: [],
      isLastEntryEnded: false,
    };
    cellUpdateStores.set(table, store);
  }
  return store;
}

function getCurrentData(table: DataGridInstance, store: CellUpdateStore) {
  const { reported } = store;
  const { data } = table.options;
  return reported?.from === data &&
    reported.coreRowModelVersion ===
      dataGridRowModels.coreRowModelVersions.get(table)
    ? reported.data
    : data;
}

function getDataIndex(
  table: DataGridInstance,
  data: readonly RowData[],
  rowId: string,
) {
  if (data === table.options.data) {
    return table.getCoreRowModel().rowsById[rowId]?.index ?? -1;
  }
  const { rowIndexes } = getCellUpdateStore(table);
  let indexes = rowIndexes.get(data);
  if (!indexes) {
    indexes = new Map();
    for (let index = 0; index < data.length; index++) {
      const row = data[index];
      if (row !== undefined) indexes.set(table.getRowId(row, index), index);
    }
    rowIndexes.set(data, indexes);
  }
  return indexes.get(rowId) ?? -1;
}

function reportDataChange(
  table: DataGridInstance,
  store: CellUpdateStore,
  nextData: RowData[],
  details: Omit<DataChangeDetails<RowData>, 'reason'>,
) {
  table.getCoreRowModel();
  store.reported = {
    from: table.options.data,
    data: nextData,
    coreRowModelVersion: dataGridRowModels.coreRowModelVersions.get(table),
  };
  table.options.onDataChange?.(nextData, {
    reason: store.reason ?? 'update-cells',
    ...details,
  });
}

export const dataGridCellUpdateStore = {
  getCellUpdateStore,
  getCurrentData,
  getDataIndex,
  reportDataChange,
};

export interface IndexedRow {
  row: RowData;
  index: number;
}

export interface HistoryEntry {
  changes: CellChange[];
  addedRows: IndexedRow[];
  removedRows: IndexedRow[];
  timestamp: number;
  editingCellKey?: string;
}

type CellListeners = Set<() => void>;
export type RowValues = Record<string, unknown>;

export interface CellUpdateStore {
  listeners: Map<string, Map<string, CellListeners>>;
  pending: Set<string>;
  copies: Map<string, { base: unknown; copy: RowValues }>;
  notify: Set<CellListeners>;
  recordedCells: Map<string, Set<string>>;
  reported: {
    from: readonly RowData[];
    data: RowData[];
    coreRowModelVersion: number | undefined;
  } | null;
  undoStack: HistoryEntry[];
  redoStack: HistoryEntry[];
  isLastEntryEnded: boolean;
  rowIndexes: WeakMap<readonly RowData[], Map<string, number>>;
  reason: DataChangeReason | null;
}
