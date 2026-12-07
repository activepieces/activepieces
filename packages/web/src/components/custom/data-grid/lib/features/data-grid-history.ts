import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type {
  CellUpdateStore,
  HistoryEntry,
} from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';

const MAX_UNDO_STEPS = 100;
const HISTORY_ENTRY_MERGE_DELAY_MS = 300;

function addHistoryEntry(
  table: DataGridInstance,
  store: CellUpdateStore,
  entry: HistoryEntry,
) {
  if (!getIsUndoRedoEnabled(table)) return;
  const last = store.undoStack.at(-1);
  const byKey = new Map(
    last?.changes.map((change) => [
      dataGridSelection.getCellKey(change.rowId, change.columnId),
      change,
    ]),
  );

  if (
    last &&
    !store.isLastEntryEnded &&
    getIsCellsOnly(last) &&
    getIsCellsOnly(entry) &&
    (entry.timestamp - last.timestamp < HISTORY_ENTRY_MERGE_DELAY_MS ||
      (entry.editingCellKey !== undefined &&
        entry.editingCellKey === last.editingCellKey)) &&
    entry.changes.every((change) =>
      byKey.has(dataGridSelection.getCellKey(change.rowId, change.columnId)),
    )
  ) {
    for (const change of entry.changes) {
      const key = dataGridSelection.getCellKey(change.rowId, change.columnId);
      const existing = byKey.get(key);
      byKey.set(
        key,
        existing ? { ...existing, newValue: change.newValue } : change,
      );
    }
    last.changes = [...byKey.values()].filter(
      (change) => !Object.is(change.previousValue, change.newValue),
    );
    last.timestamp = entry.timestamp;
    if (last.changes.length === 0) store.undoStack.pop();
  } else {
    store.undoStack.push(entry);
    if (store.undoStack.length > MAX_UNDO_STEPS) store.undoStack.shift();
  }

  store.isLastEntryEnded = false;
  store.redoStack = [];
}

function getEditingCellKey(table: DataGridInstance, changes: CellChange[]) {
  const editingCell = table.atoms.editingCell.get();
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

function endLastHistoryEntry(table: DataGridInstance) {
  dataGridCellUpdateStore.getCellUpdateStore(table).isLastEntryEnded = true;
}

function getIsUndoRedoEnabled(table: DataGridInstance) {
  return !table.options.readOnly && (table.options.enableUndoRedo ?? true);
}

function getIsCellsOnly(step: HistoryEntry) {
  return step.addedRows.length === 0 && step.removedRows.length === 0;
}

export const dataGridHistoryEntries = {
  addHistoryEntry,
  getEditingCellKey,
  endLastHistoryEntry,
};
