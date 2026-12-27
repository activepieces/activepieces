// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import i18next from 'i18next';
import { toast } from 'sonner';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataChangeDetails } from '@/components/custom/data-grid/lib/data-grid-types';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

describe('data grid copy and cut', () => {
  beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: {} });
  });

  afterEach(() => {
    vi.mocked(toast.error).mockClear();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('tells the user when Copy cannot write to the clipboard', async () => {
    stubClipboardWrite(() => Promise.reject(new Error('blocked')));
    const { result } = renderGrid();
    act(() => {
      result.current.table.setCellSelection([cellRange('r1')]);
    });

    await act(() => result.current.table.copySelectedCells());

    expect(toast.error).toHaveBeenCalledWith('Failed to copy to clipboard');
  });

  it('tells the user when Cut cannot write to the clipboard, and clears nothing', async () => {
    stubClipboardWrite(() => Promise.reject(new Error('blocked')));
    const { result, reportedChanges } = renderGrid();
    act(() => {
      result.current.table.setCellSelection([cellRange('r1')]);
    });

    await act(() => result.current.table.cutSelectedCells());

    expect(toast.error).toHaveBeenCalledWith('Failed to copy to clipboard');
    expect(reportedChanges).toEqual([]);
  });

  it('clears the cells it copied when the selection moves during the clipboard write', async () => {
    let finishWrite: () => void = () => undefined;
    stubClipboardWrite(
      () =>
        new Promise<void>((resolve) => {
          finishWrite = resolve;
        }),
    );
    const { result, reportedChanges } = renderGrid();
    act(() => {
      result.current.table.setCellSelection([cellRange('r1')]);
    });

    const cut = result.current.table.cutSelectedCells();
    act(() => {
      result.current.table.setCellSelection([cellRange('r2')]);
    });
    finishWrite();
    await act(() => cut);

    expect(reportedChanges.flatMap((details) => details.changes)).toEqual([
      {
        rowId: 'r1',
        columnId: 'name',
        previousValue: 'Alpha',
        newValue: '',
      },
    ]);
  });
});

function renderGrid() {
  const reportedChanges: DataChangeDetails<Row>[] = [];
  const view = renderHook(() =>
    useDataGrid<Row>({
      data: [
        { id: 'r1', name: 'Alpha' },
        { id: 'r2', name: 'Beta' },
      ],
      columns: [{ id: 'name', accessorKey: 'name' }],
      getRowId: (row) => row.id,
      onDataChange: (_data, details) => {
        reportedChanges.push(details);
      },
      insertPastedRowsPastLoadedRows: () => undefined,
    }),
  );
  return { ...view, reportedChanges };
}

function stubClipboardWrite(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
}

function cellRange(rowId: string) {
  return {
    anchorRowId: rowId,
    anchorColumnId: 'name',
    focusRowId: rowId,
    focusColumnId: 'name',
  };
}

type Row = { id: string; name: string };
