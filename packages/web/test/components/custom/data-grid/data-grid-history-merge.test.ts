import { describe, expect, it } from 'vitest';

import { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';
import {
  DataGridHistoryEntry,
  dataGridHistoryEntries,
} from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

describe('dataGridHistoryEntries.mergeEntries', () => {
  it('keeps the first value before and the last value after for each cell, and drops cells that are back where they started', () => {
    const merged = dataGridHistoryEntries.mergeEntries({
      earlierEntry: entryWith({
        timestamp: 1,
        changes: [
          change({ rowId: 'r1', previousValue: 'a', newValue: 'b' }),
          change({ rowId: 'r2', previousValue: 'x', newValue: 'y' }),
        ],
      }),
      laterEntry: entryWith({
        timestamp: 2,
        changes: [
          change({ rowId: 'r1', previousValue: 'b', newValue: 'c' }),
          change({ rowId: 'r2', previousValue: 'y', newValue: 'x' }),
          change({ rowId: 'r3', previousValue: 'p', newValue: 'q' }),
        ],
      }),
    });

    expect(merged.changes).toEqual([
      change({ rowId: 'r1', previousValue: 'a', newValue: 'c' }),
      change({ rowId: 'r3', previousValue: 'p', newValue: 'q' }),
    ]);
    expect(merged.timestamp).toBe(2);
  });

  it('merges a large paste into the entry before it in linear time', () => {
    const cellCount = 20_000;
    const earlierChanges = Array.from({ length: cellCount }, (_, index) =>
      change({ rowId: `r${index}`, previousValue: 0, newValue: 1 }),
    );
    const laterChanges = Array.from({ length: cellCount }, (_, index) =>
      change({ rowId: `r${index}`, previousValue: 1, newValue: 2 }),
    );

    const startedAt = performance.now();
    const merged = dataGridHistoryEntries.mergeEntries({
      earlierEntry: entryWith({ timestamp: 1, changes: earlierChanges }),
      laterEntry: entryWith({ timestamp: 2, changes: laterChanges }),
    });
    const elapsedMs = performance.now() - startedAt;

    expect(merged.changes).toHaveLength(cellCount);
    expect(elapsedMs).toBeLessThan(2_000);
  });
});

function change({
  rowId,
  previousValue,
  newValue,
}: {
  rowId: string;
  previousValue: unknown;
  newValue: unknown;
}): CellChange {
  return { rowId, columnId: 'name', previousValue, newValue };
}

function entryWith({
  timestamp,
  changes,
}: {
  timestamp: number;
  changes: CellChange[];
}): DataGridHistoryEntry {
  return {
    changes,
    addedRows: [],
    removedRows: [],
    cellSelectionBefore: [],
    timestamp,
  };
}
