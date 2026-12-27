// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LongTextCell,
  NumberCell,
} from '@/components/custom/data-grid/data-grid-cell-variants';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataGridCellProps } from '@/components/custom/data-grid/lib/data-grid-types';

describe('long text cell', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds the key that started the edit once, also after a delayed save', () => {
    vi.useFakeTimers();
    const cell = startEditing({ columnId: 'name', pendingChar: 'h' });
    render(<LongTextCell {...toCellProps(cell)} />);

    expect(readTextboxValue(screen.getByRole('textbox'))).toBe('Alphah');

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Alphahi' },
    });
    act(() => {
      vi.advanceTimersByTime(LONGER_THAN_THE_SAVE_DELAY_MS);
    });

    expect(cell.getValue()).toBe('Alphahi');
    expect(readTextboxValue(screen.getByRole('textbox'))).toBe('Alphahi');
  });
});

describe('number cell', () => {
  const languageBefore = i18next.language;

  beforeEach(() => {
    i18next.language = 'en';
  });

  afterEach(() => {
    i18next.language = languageBefore;
  });

  it.each([
    { pendingChar: '-', typed: '-5', saved: -5 },
    { pendingChar: '.', typed: '.5', saved: 0.5 },
    { pendingChar: '7', typed: '7', saved: 7 },
  ])(
    'keeps "$pendingChar" when it starts the edit of an empty cell',
    ({ pendingChar, typed, saved }) => {
      const cell = startEditing({
        columnId: 'amount',
        pendingChar,
        rowId: 'r2',
      });
      render(<NumberCell {...toCellProps(cell)} />);

      expect(readTextboxValue(screen.getByRole('textbox'))).toBe(pendingChar);

      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: typed },
      });
      fireEvent.blur(screen.getByRole('textbox'));

      expect(cell.getValue()).toBe(saved);
    },
  );

  it('adds a digit to the value and ignores a letter that starts the edit', () => {
    const digitCell = startEditing({ columnId: 'amount', pendingChar: '7' });
    const { unmount } = render(<NumberCell {...toCellProps(digitCell)} />);
    expect(readTextboxValue(screen.getByRole('textbox'))).toBe('427');
    unmount();

    const letterCell = startEditing({ columnId: 'amount', pendingChar: 'a' });
    render(<NumberCell {...toCellProps(letterCell)} />);
    expect(readTextboxValue(screen.getByRole('textbox'))).toBe('42');
  });

  it('keeps the saved number when the typed text is not a number', () => {
    const cell = startEditing({ columnId: 'amount', pendingChar: '-' });
    render(<NumberCell {...toCellProps(cell)} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '42-' } });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(cell.getValue()).toBe(42);
  });

  it('reads a decimal comma in a language that writes one', () => {
    i18next.language = 'de';
    const cell = startEditing({
      columnId: 'amount',
      pendingChar: ',',
      rowId: 'r2',
    });
    render(<NumberCell {...toCellProps(cell)} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: ',25' } });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(cell.getValue()).toBe(0.25);
  });

  it('reads the thousands separator of the app language', () => {
    const cell = startEditing({ columnId: 'amount', pendingChar: '1' });
    render(<NumberCell {...toCellProps(cell)} />);

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '1,000' },
    });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(cell.getValue()).toBe(1000);
  });

  it('keeps the saved number when the separators do not read as one number', () => {
    const cell = startEditing({ columnId: 'amount', pendingChar: '1' });
    render(<NumberCell {...toCellProps(cell)} />);

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '1,5' } });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(cell.getValue()).toBe(42);
  });

  it('starts the edit with the number written in the app language', () => {
    i18next.language = 'de';
    const cell = startEditing({ columnId: 'amount', pendingChar: ',' });
    render(<NumberCell {...toCellProps(cell)} />);

    expect(readTextboxValue(screen.getByRole('textbox'))).toBe('42,');

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '42,5' },
    });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(cell.getValue()).toBe(42.5);
  });

  it('reads full-width digits typed with an input method', () => {
    const cell = startEditing({
      columnId: 'amount',
      pendingChar: '1',
      rowId: 'r2',
    });
    render(<NumberCell {...toCellProps(cell)} />);

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '１２' },
    });
    fireEvent.blur(screen.getByRole('textbox'));

    expect(cell.getValue()).toBe(12);
  });
});

function startEditing({
  columnId,
  pendingChar,
  rowId = 'r1',
}: {
  columnId: keyof Row;
  pendingChar: string;
  rowId?: string;
}) {
  const { result } = renderHook(() =>
    useDataGrid<Row>({
      data: [
        { id: 'r1', name: 'Alpha', amount: 42 },
        { id: 'r2', name: '', amount: null },
      ],
      columns: [
        { id: 'name', accessorKey: 'name' },
        { id: 'amount', accessorKey: 'amount' },
      ],
      getRowId: (row) => row.id,
      insertPastedRowsPastLoadedRows: () => undefined,
    }),
  );
  const cell = result.current.table
    .getRowModel()
    .rowsById[rowId]?.getAllCellsByColumnId()[columnId];
  if (cell === undefined) {
    throw new Error(`Expected the ${columnId} cell of row ${rowId}`);
  }
  act(() => {
    cell.startEditing({ pendingChar });
  });
  return cell;
}

function toCellProps(
  cell: DataGridCellProps<Row>['cell'],
): DataGridCellProps<Row> {
  return {
    cell,
    columnIndex: 0,
    isEditing: true,
    isFocused: true,
    isSelected: true,
    isRowHighlighted: false,
    readOnly: false,
    rowHeight: 'short',
    width: '100px',
    pinned: false,
    pinnedOffset: '0px',
  };
}

function readTextboxValue(element: HTMLElement): string {
  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement
  ) {
    return element.value;
  }
  throw new Error('Expected a text input');
}

const LONGER_THAN_THE_SAVE_DELAY_MS = 400;

type Row = { id: string; name: string; amount: number | null };
