// @vitest-environment jsdom
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DataGridCell } from '@/components/custom/data-grid/data-grid-cell';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';

describe('data grid with a pinned column', () => {
  it('lists the pinned column first, as the grid draws it', () => {
    const { result } = renderGrid();

    expect(
      dataGridColumnLayout
        .getColumnsInScreenOrder(result.current.table)
        .map((column) => column.id),
    ).toEqual(['due', 'name', 'amount']);
  });

  it('selects the cells of the pinned column when a row is selected', () => {
    const { result } = renderGrid();

    act(() => {
      result.current.table.setRowSelection({ r1: true });
    });

    expect(result.current.table.getIsCellSelected('r1', 'due')).toBe(true);
    expect(result.current.table.getIsCellSelected('r1', 'amount')).toBe(true);
  });

  it('moves right from the pinned column to the next column on screen', () => {
    const { result } = renderGrid();

    act(() => {
      result.current.table.setFocusedCell('r1', 'due');
    });

    expect(
      result.current.table.getNavigationTarget(
        { rowId: 'r1', columnId: 'due' },
        'right',
      ),
    ).toEqual({ rowId: 'r1', columnId: 'name' });
  });
});

describe('data grid column widths', () => {
  it('gives every column its width again after hide all, a column list change, and show all', () => {
    const allHidden: Record<string, boolean> = {
      name: false,
      due: false,
      amount: false,
    };
    const columnsAfterRefetch = toColumns(['name', 'due', 'amount']);
    const { result, rerender } = renderHook(
      ({ columns, columnVisibility }) =>
        useDataGrid<Row>({
          data: ROWS,
          columns,
          getRowId: (row) => row.id,
          insertPastedRowsPastLoadedRows: () => undefined,
          state: { columnVisibility },
        }),
      {
        initialProps: {
          columns: toColumns(['name', 'due', 'amount']),
          columnVisibility: allHidden,
        },
      },
    );

    rerender({ columns: columnsAfterRefetch, columnVisibility: allHidden });
    rerender({ columns: columnsAfterRefetch, columnVisibility: {} });

    expect(result.current.columnSizeVars).toMatchObject({
      '--col-name-size': expect.any(Number),
      '--col-due-size': expect.any(Number),
      '--col-amount-size': expect.any(Number),
    });
  });
});

describe('data grid cell editing', () => {
  it('keeps the edited cell selected after Enter saves the edit', () => {
    const { result } = renderGrid();
    const { table } = result.current;
    const cell = table.getRowModel().rowsById['r1']?.getAllCellsByColumnId()[
      'name'
    ];
    if (cell === undefined) {
      throw new Error('Expected the name cell of row r1 in the grid');
    }
    act(() => {
      table.setFocusedCell('r1', 'name');
      cell.startEditing();
    });
    const { getByTestId } = render(
      <DataGridCell
        cell={cell}
        columnIndex={1}
        isEditing
        isFocused
        isSelected
        isRowHighlighted={false}
        readOnly={false}
        rowHeight="short"
        width="100px"
        pinned={false}
        pinnedOffset="0px"
        commitOnEnter
      />,
    );

    act(() => {
      fireEvent.keyDown(getByTestId('data-grid-cell-r1-name'), {
        key: 'Enter',
      });
    });

    expect(table.getEditingCell()).toBeNull();
    expect(table.getFocusedCell()?.row.id).toBe('r1');
    expect(table.getFocusedCell()?.column.id).toBe('name');
  });
});

function renderGrid() {
  return renderHook(() =>
    useDataGrid<Row>({
      data: ROWS,
      columns: toColumns(['name', 'due', 'amount']),
      getRowId: (row) => row.id,
      enableRowSelection: true,
      insertPastedRowsPastLoadedRows: () => undefined,
      state: { columnPinning: { start: ['due'], end: [] } },
    }),
  );
}

function toColumns(columnIds: (keyof Row)[]) {
  return columnIds.map((id) => ({ id, accessorKey: id }));
}

const ROWS: Row[] = [
  { id: 'r1', name: 'Alpha', amount: 1, due: '2026-01-01' },
  { id: 'r2', name: 'Beta', amount: 2, due: '2026-01-02' },
];

type Row = { id: string; name: string; amount: number; due: string };
