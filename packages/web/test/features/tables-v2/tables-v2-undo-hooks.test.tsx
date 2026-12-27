// @vitest-environment jsdom
import {
  FieldType,
  TableV2FieldResponse,
  TableV2SortOrder,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { tableV2GridColumns } from '@/features/tables-v2/components/table-v2-grid-columns';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';
import { tablesV2UiHooks } from '@/features/tables-v2/hooks/tables-v2-ui-hooks';
import { tablesV2UndoHooks } from '@/features/tables-v2/hooks/tables-v2-undo-hooks';
import { HistoryEntryKind } from '@/features/tables-v2/lib/table-v2-history';
import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';

describe('Tables v2 undo entries', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('one typing session in a cell is one undo entry', () => {
    const onDataChange = vi.fn();
    const { result } = renderHook(
      () => {
        const addHistoryEntry = tablesV2UiHooks.useTableViewStateContext(
          (state) => state.addHistoryEntry,
        );
        const { undo, redo } = tablesV2UndoHooks.useUndoRedo();
        return useDataGrid<Row>({
          data: ROWS,
          columns: [{ id: 'name', accessorKey: 'name' }],
          getRowId: (row) => row.id,
          onUndo: undo,
          onRedo: redo,
          insertPastedRowsPastLoadedRows: () => undefined,
          onDataChange: (rows, details) => {
            onDataChange(rows, details);
            if (details.historyEntry !== null) {
              addHistoryEntry({
                entry: {
                  kind: HistoryEntryKind.RECORDS,
                  gridEntry: details.historyEntry,
                },
                mergesIntoLastEntry: details.mergesIntoLastEntry,
              });
            }
          },
        });
      },
      { wrapper: Wrapper },
    );

    act(() => {
      result.current.table.setEditingCell({ rowId: 'r1', columnId: 'name' });
    });
    act(() => {
      findNameCell(result.current.table).setValue('Beta 1');
    });
    vi.advanceTimersByTime(LONGER_THAN_A_PAUSE_BETWEEN_KEYS_MS);
    act(() => {
      findNameCell(result.current.table).setValue('Beta 12');
    });

    onDataChange.mockClear();
    act(() => {
      result.current.table.undo();
    });
    expect(onDataChange).toHaveBeenCalledTimes(1);
    expect(onDataChange).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        reason: 'undo',
        changes: [
          {
            rowId: 'r1',
            columnId: 'name',
            previousValue: 'Beta 12',
            newValue: 'Beta',
          },
        ],
      }),
    );

    onDataChange.mockClear();
    act(() => {
      result.current.table.undo();
    });
    expect(onDataChange).not.toHaveBeenCalled();
  });

  it('one column resize is one undo entry', () => {
    const resize = { isInProgress: false };
    const { result } = renderHook(
      () => ({
        layout: tableV2GridColumns.useColumnLayout({
          canEditTable: true,
          onExpandRecord: () => undefined,
          getIsColumnResizing: () => resize.isInProgress,
        }),
        undoRedo: tablesV2UndoHooks.useUndoRedo(),
        undoEntries: tablesV2UiHooks.useTableViewStateContext(
          (state) => state.undoEntries,
        ),
      }),
      { wrapper: Wrapper },
    );

    resize.isInProgress = true;
    act(() => {
      result.current.layout.onColumnSizingChange({ name: 200 });
    });
    act(() => {
      result.current.layout.onColumnSizingChange({ name: 240 });
    });
    act(() => {
      result.current.layout.onColumnSizingChange((widths) => ({
        ...widths,
        name: 260,
      }));
    });
    resize.isInProgress = false;
    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup'));
    });
    expect(result.current.layout.columnWidths).toEqual({ name: 260 });

    act(() => {
      result.current.undoRedo.undo(NO_GRID);
    });
    expect(result.current.layout.columnWidths).toEqual({});
    expect(result.current.undoEntries).toHaveLength(0);
  });

  it('undo puts back the previous view and redo applies the change again, also in local storage', () => {
    const { result } = renderViewSettingsWithUndo();
    act(() => {
      result.current.changeViewSettings({ sort: [AMOUNT_DESC] });
    });

    act(() => {
      result.current.undoRedo.undo(NO_GRID);
    });
    expect(result.current.viewSettings.sort).toEqual([]);
    expect(renderViewSettingsWithUndo().result.current.viewSettings.sort).toEqual(
      [],
    );

    act(() => {
      result.current.undoRedo.redo(NO_GRID);
    });
    expect(result.current.viewSettings.sort).toEqual([AMOUNT_DESC]);
    expect(renderViewSettingsWithUndo().result.current.viewSettings.sort).toEqual(
      [AMOUNT_DESC],
    );
  });

  it('undo goes back one view change at a time and keeps the changes before it', () => {
    const { result } = renderViewSettingsWithUndo();
    act(() => {
      result.current.changeViewSettings({ sort: [AMOUNT_DESC] });
    });
    act(() => {
      result.current.changeViewSettings({ hiddenFieldExternalIds: ['notes'] });
    });

    act(() => {
      result.current.undoRedo.undo(NO_GRID);
    });
    expect(result.current.viewSettings.hiddenFieldExternalIds).toEqual([]);
    expect(result.current.viewSettings.sort).toEqual([AMOUNT_DESC]);

    act(() => {
      result.current.undoRedo.undo(NO_GRID);
    });
    expect(result.current.viewSettings.sort).toEqual([]);
  });
});

function renderViewSettingsWithUndo() {
  return renderHook(
    () => ({
      undoRedo: tablesV2UndoHooks.useUndoRedo(),
      viewSettings: tablesV2UiHooks.useTableViewStateContext(
        (state) => state.viewSettings,
      ),
      changeViewSettings: tablesV2UiHooks.useTableViewStateContext(
        (state) => state.changeViewSettings,
      ),
    }),
    { wrapper: Wrapper },
  );
}

function Wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(
    tablesV2QueryKeys.fields({ tableExternalId: TABLE }),
    FIELDS,
  );
  return (
    <QueryClientProvider client={queryClient}>
      <TableV2ViewStoreProvider tableExternalId={TABLE}>
        {children}
      </TableV2ViewStoreProvider>
    </QueryClientProvider>
  );
}

function findNameCell(table: ReturnType<typeof useDataGrid<Row>>['table']) {
  const cell = table.getRowModel().rowsById['r1']?.getAllCellsByColumnId()[
    'name'
  ];
  if (cell === undefined) {
    throw new Error('Expected the name cell of record r1 in the grid');
  }
  return cell;
}

const TABLE = 'tbl_people';
const LONGER_THAN_A_PAUSE_BETWEEN_KEYS_MS = 1000;
const NO_GRID = { applyHistoryEntry: vi.fn() };

const AMOUNT_DESC = {
  fieldExternalId: 'amount',
  order: TableV2SortOrder.DESC,
};

const ROWS: Row[] = [
  { id: 'r1', name: 'Beta' },
  { id: 'r2', name: 'Delta' },
];

const FIELDS: TableV2FieldResponse[] = [
  {
    id: 'fld_name',
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z',
    tableId: 'tbl_1',
    externalId: 'name',
    name: 'Name',
    type: FieldType.TEXT,
    description: null,
    position: 0,
  },
];

type Row = { id: string; name: string };
