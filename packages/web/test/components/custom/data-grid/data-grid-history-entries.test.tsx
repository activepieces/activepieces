// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataChangeDetails } from '@/components/custom/data-grid/lib/data-grid-types';
import {
  DataGridHistoryEntry,
  HistoryDirection,
} from '@/components/custom/data-grid/lib/features/data-grid-history-entries';

describe('data grid undo entries it reports', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports a cell edit with its undo entry', () => {
    const { result, reportedChanges } = renderGrid();

    act(() => {
      findNameCell(result.current.table).setValue('Beta 1');
    });

    expect(reportedChanges).toHaveLength(1);
    expect(reportedChanges[0]).toMatchObject({
      reason: 'edit',
      mergesIntoLastEntry: false,
      historyEntry: {
        changes: [
          {
            rowId: 'r1',
            columnId: 'name',
            previousValue: 'Beta',
            newValue: 'Beta 1',
          },
        ],
        addedRows: [],
        removedRows: [],
      },
    });
  });

  it('a later edit in the same editing session continues the last undo entry', () => {
    const { result, reportedChanges } = renderGrid();

    act(() => {
      result.current.table.setEditingCell({ rowId: 'r1', columnId: 'name' });
    });
    act(() => {
      findNameCell(result.current.table).setValue('Beta 1');
    });
    vi.advanceTimersByTime(LONGER_THAN_THE_MERGE_DELAY_MS);
    act(() => {
      findNameCell(result.current.table).setValue('Beta 12');
    });

    expect(
      reportedChanges.map((details) => details.mergesIntoLastEntry),
    ).toEqual([false, true]);
  });

  it('an edit after the editing cell changes starts a new undo entry', () => {
    const { result, reportedChanges } = renderGrid();

    act(() => {
      result.current.table.setEditingCell({ rowId: 'r1', columnId: 'name' });
    });
    act(() => {
      findNameCell(result.current.table).setValue('Beta 1');
    });
    act(() => {
      result.current.table.setEditingCell(null);
    });
    act(() => {
      result.current.table.setEditingCell({ rowId: 'r1', columnId: 'name' });
    });
    act(() => {
      findNameCell(result.current.table).setValue('Beta 12');
    });

    expect(
      reportedChanges.map((details) => details.mergesIntoLastEntry),
    ).toEqual([false, false]);
  });

  it('a quick repeat on the same cell continues the last undo entry and a slow one does not', () => {
    const { result, reportedChanges } = renderGrid();

    act(() => {
      findNameCell(result.current.table).setValue('Beta 1');
    });
    vi.advanceTimersByTime(SHORTER_THAN_THE_MERGE_DELAY_MS);
    act(() => {
      findNameCell(result.current.table).setValue('Beta 12');
    });
    vi.advanceTimersByTime(LONGER_THAN_THE_MERGE_DELAY_MS);
    act(() => {
      findNameCell(result.current.table).setValue('Beta 123');
    });

    expect(
      reportedChanges.map((details) => details.mergesIntoLastEntry),
    ).toEqual([false, true, false]);
  });

  it('an edit after an undo request starts a new undo entry', () => {
    const onUndo = vi.fn();
    const { result, reportedChanges } = renderGrid({ onUndo });

    act(() => {
      findNameCell(result.current.table).setValue('Beta 1');
    });
    act(() => {
      result.current.table.undo();
    });
    act(() => {
      findNameCell(result.current.table).setValue('Beta 12');
    });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(
      reportedChanges.map((details) => details.mergesIntoLastEntry),
    ).toEqual([false, false]);
  });

  it('asks the owner of the undo entries to redo', () => {
    const onRedo = vi.fn();
    const { result } = renderGrid({ onRedo });

    act(() => {
      result.current.table.redo();
    });

    expect(onRedo).toHaveBeenCalledTimes(1);
  });
});

describe('data grid paste that adds rows', () => {
  it('reports the pasted values as a continuation of the entry that added the rows', async () => {
    const { result, reportedChanges } = renderGrid({
      createRowsForPaste: ({ count }) =>
        Promise.resolve(
          Array.from({ length: count }, (_, index) => ({
            id: `new${index}`,
            name: '',
          })),
        ),
    });
    act(() => {
      result.current.table.setFocusedCell('r2', 'name');
    });

    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
    await result.current.table.pasteCells({
      clipboard: { text: 'A\nB\nC', html: '' },
    });
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

    expect(
      reportedChanges.map((details) => ({
        addedRowCount: details.historyEntry?.addedRows.length,
        changeCount: details.historyEntry?.changes.length,
        mergesIntoLastEntry: details.mergesIntoLastEntry,
      })),
    ).toEqual([
      { addedRowCount: 2, changeCount: 0, mergesIntoLastEntry: false },
      { addedRowCount: 0, changeCount: 3, mergesIntoLastEntry: true },
    ]);
  });

  it('sends the rows past the last loaded row to be inserted when some rows are not loaded yet', async () => {
    const createRowsForPaste = vi.fn(() => Promise.resolve<Row[]>([]));
    const insertPastedRowsPastLoadedRows = vi.fn();
    const { result } = renderGrid({
      createRowsForPaste,
      hasMoreRows: true,
      insertPastedRowsPastLoadedRows,
    });
    act(() => {
      result.current.table.setFocusedCell('r2', 'name');
    });

    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', false);
    await result.current.table.pasteCells({
      clipboard: { text: 'A\nB\nC', html: '' },
    });
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

    expect(createRowsForPaste).not.toHaveBeenCalled();
    expect(insertPastedRowsPastLoadedRows).toHaveBeenCalledWith([
      { name: 'B' },
      { name: 'C' },
    ]);
  });
});

describe('data grid replay of an undo entry', () => {
  it('reports the replay without a new undo entry', () => {
    const { result, reportedChanges } = renderGrid();

    act(() => {
      result.current.table.applyHistoryEntry({
        entry: cellEntry({ rowId: 'r1' }),
        direction: HistoryDirection.UNDO,
      });
    });

    expect(reportedChanges).toHaveLength(1);
    expect(reportedChanges[0]).toMatchObject({
      reason: 'undo',
      historyEntry: null,
      mergesIntoLastEntry: false,
      changes: [
        {
          rowId: 'r1',
          columnId: 'name',
          previousValue: 'Beta',
          newValue: 'Alpha',
        },
      ],
    });
  });

  it('puts back the cell selection from before the change on undo', () => {
    const { result } = renderGrid();

    act(() => {
      result.current.table.applyHistoryEntry({
        entry: {
          ...cellEntry({ rowId: 'r1' }),
          cellSelectionBefore: [cellRange({ rowId: 'r2' })],
        },
        direction: HistoryDirection.UNDO,
      });
    });

    expect(result.current.table.atoms.cellSelection.get()).toEqual([
      cellRange({ rowId: 'r2' }),
    ]);
  });

  it('drops selection ranges of records that are not in the grid', () => {
    const { result } = renderGrid();

    act(() => {
      result.current.table.applyHistoryEntry({
        entry: {
          ...cellEntry({ rowId: 'r1' }),
          cellSelectionBefore: [
            cellRange({ rowId: 'r1' }),
            cellRange({ rowId: 'gone' }),
          ],
        },
        direction: HistoryDirection.UNDO,
      });
    });

    expect(result.current.table.atoms.cellSelection.get()).toEqual([
      cellRange({ rowId: 'r1' }),
    ]);
  });

  it('reports cell changes to records the grid does not show, so they can still be saved', () => {
    const { result, reportedChanges } = renderGrid();
    const entry = cellEntry({ rowId: 'hidden' });

    act(() => {
      result.current.table.applyHistoryEntry({
        entry,
        direction: HistoryDirection.UNDO,
      });
    });
    expect(reportedChanges.at(-1)).toMatchObject({
      reason: 'undo',
      changes: [
        {
          rowId: 'hidden',
          columnId: 'name',
          previousValue: 'Beta',
          newValue: 'Alpha',
        },
      ],
    });

    act(() => {
      result.current.table.applyHistoryEntry({
        entry,
        direction: HistoryDirection.REDO,
      });
    });
    expect(reportedChanges.at(-1)).toMatchObject({
      reason: 'redo',
      changes: [
        {
          rowId: 'hidden',
          columnId: 'name',
          previousValue: 'Alpha',
          newValue: 'Beta',
        },
      ],
    });
  });

  it('reports the delete when undoing an insert of a record the grid does not show', () => {
    const hiddenRow = { id: 'hidden', name: 'Gamma' };
    const { result, reportedChanges } = renderGrid();

    act(() => {
      result.current.table.applyHistoryEntry({
        entry: {
          changes: [],
          addedRows: [{ row: hiddenRow, index: 2 }],
          removedRows: [],
          cellSelectionBefore: [],
          timestamp: 0,
        },
        direction: HistoryDirection.UNDO,
      });
    });

    expect(reportedChanges.at(-1)).toMatchObject({
      reason: 'undo',
      removedRows: [hiddenRow],
    });
  });
});

function renderGrid({
  onUndo,
  onRedo,
  createRowsForPaste,
  hasMoreRows,
  insertPastedRowsPastLoadedRows = () => undefined,
}: {
  onUndo?: () => void;
  onRedo?: () => void;
  createRowsForPaste?: (details: { count: number }) => Promise<Row[]>;
  hasMoreRows?: boolean;
  insertPastedRowsPastLoadedRows?: (
    rowValues: Record<string, unknown>[],
  ) => void;
} = {}) {
  const reportedChanges: DataChangeDetails<Row>[] = [];
  const rendered = renderHook(() =>
    useDataGrid<Row>({
      data: ROWS,
      columns: [
        {
          id: 'name',
          accessorKey: 'name',
          meta: { parseValue: (text) => text },
        },
      ],
      getRowId: (row) => row.id,
      onUndo,
      onRedo,
      createRowsForPaste,
      hasMoreRows,
      insertPastedRowsPastLoadedRows,
      onDataChange: (_rows, details) => {
        reportedChanges.push(details);
      },
    }),
  );
  return { ...rendered, reportedChanges };
}

function findNameCell(table: ReturnType<typeof useDataGrid<Row>>['table']) {
  const cell = table.getRowModel().rowsById['r1']?.getAllCellsByColumnId()[
    'name'
  ];
  if (cell === undefined) {
    throw new Error('Expected the name cell of row r1 in the grid');
  }
  return cell;
}

function cellEntry({ rowId }: { rowId: string }): DataGridHistoryEntry {
  return {
    changes: [
      { rowId, columnId: 'name', previousValue: 'Alpha', newValue: 'Beta' },
    ],
    addedRows: [],
    removedRows: [],
    cellSelectionBefore: [],
    timestamp: 0,
  };
}

function cellRange({ rowId }: { rowId: string }) {
  return {
    anchorRowId: rowId,
    anchorColumnId: 'name',
    focusRowId: rowId,
    focusColumnId: 'name',
  };
}

const SHORTER_THAN_THE_MERGE_DELAY_MS = 100;
const LONGER_THAN_THE_MERGE_DELAY_MS = 1000;

const ROWS: Row[] = [
  { id: 'r1', name: 'Beta' },
  { id: 'r2', name: 'Delta' },
];

type Row = { id: string; name: string };
