// @vitest-environment jsdom
import { ColumnPinningState } from '@tanstack/react-table';
import { fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';

import { DataGridColumnHeader } from '@/components/custom/data-grid/data-grid-column-header';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';

describe('dragging a column header', () => {
  beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: {} });
  });

  it('moves a pinned column within the pinned columns', () => {
    render(<Headers />);

    dragHeader({ from: 'amount', to: 'due', side: 'before' });

    expect(readColumnPinning()).toEqual({
      start: ['amount', 'due'],
      end: [],
    });
    expect(readColumnOrder()).toEqual([]);
  });

  it('moves an unpinned column among the unpinned columns', () => {
    render(<Headers />);

    dragHeader({ from: 'notes', to: 'name', side: 'before' });

    expect(readColumnOrder()).toEqual(['due', 'amount', 'notes', 'name']);
    expect(readColumnPinning()).toEqual(PINNING);
  });

  it('does not drop a pinned column among the unpinned columns', () => {
    render(<Headers />);

    const dragOver = dragHeader({ from: 'due', to: 'name', side: 'before' });

    expect(dragOver.defaultPrevented).toBe(false);
    expect(readColumnOrder()).toEqual([]);
    expect(readColumnPinning()).toEqual(PINNING);
  });
});

function dragHeader({
  from,
  to,
  side,
}: {
  from: string;
  to: string;
  side: 'before' | 'after';
}) {
  const dataTransfer = createDataTransfer();
  const target = getHeaderButton(to);
  target.getBoundingClientRect = () => new DOMRect(100, 0, 100, 30);
  fireEvent.dragStart(getHeaderButton(from), { dataTransfer });
  const dragOver = new MouseEvent('dragover', {
    bubbles: true,
    cancelable: true,
    clientX: side === 'before' ? 110 : 190,
  });
  Object.defineProperty(dragOver, 'dataTransfer', { value: dataTransfer });
  fireEvent(target, dragOver);
  fireEvent.drop(target, { dataTransfer });
  return dragOver;
}

function createDataTransfer() {
  const data = new Map<string, string>();
  return {
    effectAllowed: 'none',
    dropEffect: 'none',
    get types() {
      return [...data.keys()];
    },
    setData: (type: string, value: string) => {
      data.set(type.toLowerCase(), value);
    },
    getData: (type: string) => data.get(type.toLowerCase()) ?? '',
  };
}

function getHeaderButton(columnId: string): HTMLElement {
  return (
    screen.getByTestId(`header-${columnId}`).querySelector('button') ??
    failMissingButton(columnId)
  );
}

function failMissingButton(columnId: string): never {
  throw new Error(`Expected a header button for ${columnId}`);
}

function readColumnPinning(): unknown {
  return JSON.parse(screen.getByTestId('pinning').textContent ?? 'null');
}

function readColumnOrder(): unknown {
  return JSON.parse(screen.getByTestId('order').textContent ?? 'null');
}

function Headers() {
  const [columnPinning, setColumnPinning] =
    useState<ColumnPinningState>(PINNING);
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const { table } = useDataGrid<Row>({
    data: [],
    columns: COLUMN_IDS.map((id) => ({ id, accessorKey: id })),
    getRowId: (row) => row.id,
    insertPastedRowsPastLoadedRows: () => undefined,
    state: { columnPinning, columnOrder },
    onColumnPinningChange: setColumnPinning,
    onColumnOrderChange: setColumnOrder,
  });
  return (
    <>
      {table.getHeaderGroups().flatMap((headerGroup) =>
        headerGroup.headers.map((header) => (
          <div key={header.id} data-testid={`header-${header.column.id}`}>
            <DataGridColumnHeader table={table} header={header} />
          </div>
        )),
      )}
      <output data-testid="pinning">{JSON.stringify(columnPinning)}</output>
      <output data-testid="order">{JSON.stringify(columnOrder)}</output>
    </>
  );
}

const COLUMN_IDS: (keyof Row)[] = ['due', 'amount', 'name', 'notes'];

const PINNING: ColumnPinningState = { start: ['due', 'amount'], end: [] };

type Row = {
  id: string;
  due: string;
  amount: number;
  name: string;
  notes: string;
};
