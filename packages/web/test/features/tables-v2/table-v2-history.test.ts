// @vitest-environment jsdom
import { TableV2SortOrder } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { DataGridHistoryEntry } from '@/components/custom/data-grid/lib/features/data-grid-history-entries';
import {
  tableV2History,
  HistoryEntry,
  HistoryEntryKind,
} from '@/features/tables-v2/lib/table-v2-history';

describe('tableV2History.addEntry', () => {
  it('adds an entry that does not continue the last one', () => {
    const undoEntries = tableV2History.addEntry({
      undoEntries: [recordsEntry(cellChange({ from: 'a', to: 'b' }))],
      entry: recordsEntry(cellChange({ from: 'b', to: 'c' })),
      mergesIntoLastEntry: false,
    });

    expect(undoEntries).toHaveLength(2);
  });

  it('merges an entry that continues the last records entry, and keeps the first value to go back to', () => {
    const undoEntries = tableV2History.addEntry({
      undoEntries: [recordsEntry(cellChange({ from: 'a', to: 'b' }))],
      entry: recordsEntry(cellChange({ from: 'b', to: 'c' })),
      mergesIntoLastEntry: true,
    });

    expect(undoEntries).toEqual([recordsEntry(cellChange({ from: 'a', to: 'c' }))]);
  });

  it('removes the last entry when the continuation puts the first value back', () => {
    const undoEntries = tableV2History.addEntry({
      undoEntries: [VIEW_STEP, recordsEntry(cellChange({ from: 'a', to: 'b' }))],
      entry: recordsEntry(cellChange({ from: 'b', to: 'a' })),
      mergesIntoLastEntry: true,
    });

    expect(undoEntries).toEqual([VIEW_STEP]);
  });

  it('does not merge into an entry that is not a records entry', () => {
    const undoEntries = tableV2History.addEntry({
      undoEntries: [recordsEntry(cellChange({ from: 'a', to: 'b' })), VIEW_STEP],
      entry: recordsEntry(cellChange({ from: 'b', to: 'c' })),
      mergesIntoLastEntry: true,
    });

    expect(undoEntries).toHaveLength(3);
  });

  it('merges the pasted values into the entry that added the records, also when the list is full', () => {
    const addedRows = [{ row: { id: 'r3', name: '' }, index: 2 }];
    const fullUndoEntries = tableV2History.addEntry({
      undoEntries: Array.from(
        { length: tableV2History.MAX_UNDO_STEPS },
        () => VIEW_STEP,
      ),
      entry: { kind: HistoryEntryKind.RECORDS, gridEntry: gridEntry({ addedRows }) },
      mergesIntoLastEntry: false,
    });
    const pastedChange = cellChange({ from: '', to: 'pasted' });

    const undoEntries = tableV2History.addEntry({
      undoEntries: fullUndoEntries,
      entry: recordsEntry(pastedChange),
      mergesIntoLastEntry: true,
    });

    expect(undoEntries).toHaveLength(tableV2History.MAX_UNDO_STEPS);
    expect(undoEntries.at(-1)).toEqual({
      kind: HistoryEntryKind.RECORDS,
      gridEntry: gridEntry({ addedRows, changes: [pastedChange] }),
    });
  });

  it('drops the oldest entry when the list is full', () => {
    const oldestEntry = recordsEntry(cellChange({ from: 'a', to: 'b' }));
    const undoEntries = tableV2History.addEntry({
      undoEntries: [
        oldestEntry,
        ...Array.from(
          { length: tableV2History.MAX_UNDO_STEPS - 1 },
          () => VIEW_STEP,
        ),
      ],
      entry: VIEW_STEP,
      mergesIntoLastEntry: false,
    });

    expect(undoEntries).toHaveLength(tableV2History.MAX_UNDO_STEPS);
    expect(undoEntries).not.toContain(oldestEntry);
  });
});

function recordsEntry(change: DataGridHistoryEntry['changes'][number]): HistoryEntry {
  return {
    kind: HistoryEntryKind.RECORDS,
    gridEntry: gridEntry({ changes: [change] }),
  };
}

function gridEntry({
  changes = [],
  addedRows = [],
}: Partial<Pick<DataGridHistoryEntry, 'changes' | 'addedRows'>>): DataGridHistoryEntry {
  return {
    changes,
    addedRows,
    removedRows: [],
    cellSelectionBefore: [],
    timestamp: 0,
  };
}

function cellChange({ from, to }: { from: string; to: string }) {
  return { rowId: 'r1', columnId: 'name', previousValue: from, newValue: to };
}

const VIEW_STEP: HistoryEntry = {
  kind: HistoryEntryKind.VIEW_SETTINGS,
  settingsBefore: { sort: [] },
  settingsAfter: {
    sort: [{ fieldExternalId: 'amount', order: TableV2SortOrder.DESC }],
  },
};
