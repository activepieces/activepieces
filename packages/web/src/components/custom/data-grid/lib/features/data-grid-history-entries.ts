import type { CellSelectionState } from '@tanstack/react-table';

import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type {
  CellChange,
  CellPosition,
} from '@/components/custom/data-grid/lib/data-grid-types';
import type { IndexedRow } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';

const HISTORY_ENTRY_MERGE_DELAY_MS = 300;

function createEntry({
  changes,
  addedRows,
  removedRows,
  cellSelectionBefore,
  editingCell,
}: CreateEntryParams): DataGridHistoryEntry {
  return {
    changes,
    addedRows,
    removedRows,
    cellSelectionBefore,
    timestamp: Date.now(),
    editingCellKey: findEditedCellKey({ changes, editingCell }),
  };
}

function findEditedCellKey({
  changes,
  editingCell,
}: FindEditedCellKeyParams): string | undefined {
  const [change] = changes;
  if (
    !change ||
    changes.length !== 1 ||
    change.rowId !== editingCell?.rowId ||
    change.columnId !== editingCell.columnId
  ) {
    return undefined;
  }
  return dataGridSelection.getCellKey(change.rowId, change.columnId);
}

function canMergeEntries({ lastEntry, entry }: CanMergeEntriesParams): boolean {
  if (lastEntry === null || !isCellsEntry(lastEntry) || !isCellsEntry(entry)) {
    return false;
  }
  const lastCellKeys = new Set(
    lastEntry.changes.map((change) =>
      dataGridSelection.getCellKey(change.rowId, change.columnId),
    ),
  );
  return (
    (entry.timestamp - lastEntry.timestamp < HISTORY_ENTRY_MERGE_DELAY_MS ||
      (entry.editingCellKey !== undefined &&
        entry.editingCellKey === lastEntry.editingCellKey)) &&
    entry.changes.every((change) =>
      lastCellKeys.has(
        dataGridSelection.getCellKey(change.rowId, change.columnId),
      ),
    )
  );
}

function isCellsEntry(entry: DataGridHistoryEntry): boolean {
  return entry.addedRows.length === 0 && entry.removedRows.length === 0;
}

function isEmptyEntry(entry: DataGridHistoryEntry): boolean {
  return entry.changes.length === 0 && isCellsEntry(entry);
}

function mergeEntries({
  earlierEntry,
  laterEntry,
}: MergeEntriesParams): DataGridHistoryEntry {
  return {
    ...earlierEntry,
    changes: mergeCellChanges({
      earlierChanges: earlierEntry.changes,
      laterChanges: laterEntry.changes,
    }),
    timestamp: laterEntry.timestamp,
  };
}

function mergeCellChanges({
  earlierChanges,
  laterChanges,
}: MergeCellChangesParams): CellChange[] {
  const changeByCellKey = laterChanges.reduce((merged, change) => {
    const key = dataGridSelection.getCellKey(change.rowId, change.columnId);
    const earlierChange = merged.get(key);
    return new Map(merged).set(
      key,
      earlierChange ? { ...earlierChange, newValue: change.newValue } : change,
    );
  }, new Map(earlierChanges.map((change) => [dataGridSelection.getCellKey(change.rowId, change.columnId), change])));
  return [...changeByCellKey.values()].filter(
    (change) => !Object.is(change.previousValue, change.newValue),
  );
}

export const dataGridHistoryEntries = {
  createEntry,
  canMergeEntries,
  mergeEntries,
  isEmptyEntry,
};

type CreateEntryParams = {
  changes: CellChange[];
  addedRows: IndexedRow[];
  removedRows: IndexedRow[];
  cellSelectionBefore: CellSelectionState;
  editingCell?: CellPosition | null;
};

type FindEditedCellKeyParams = {
  changes: CellChange[];
  editingCell: CellPosition | null | undefined;
};

type CanMergeEntriesParams = {
  lastEntry: DataGridHistoryEntry | null;
  entry: DataGridHistoryEntry;
};

type MergeEntriesParams = {
  earlierEntry: DataGridHistoryEntry;
  laterEntry: DataGridHistoryEntry;
};

type MergeCellChangesParams = {
  earlierChanges: CellChange[];
  laterChanges: CellChange[];
};

export enum HistoryDirection {
  UNDO = 'UNDO',
  REDO = 'REDO',
}

export interface DataGridHistoryEntry {
  changes: CellChange[];
  addedRows: IndexedRow[];
  removedRows: IndexedRow[];
  cellSelectionBefore: CellSelectionState;
  timestamp: number;
  editingCellKey?: string;
}
