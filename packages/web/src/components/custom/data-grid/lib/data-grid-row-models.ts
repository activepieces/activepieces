import {
  constructRow,
  makeObjectMap,
  type Row,
  type RowData,
  type RowModel,
  skipFirstRun,
  type Table,
  type TableFeatures,
  tableMemo,
} from '@tanstack/react-table';
import {
  table_autoResetCellSelection,
  table_autoResetExpanded,
  table_autoResetPageIndex,
  table_autoResetSorting,
} from '@tanstack/react-table/static-functions';

const patchedRows = new WeakSet();

interface RowChangeHint {
  from: readonly RowData[];
  removedIndexes: number[];
  insertedIndexes: number[];
}

const rowChangeHints = new WeakMap<readonly RowData[], RowChangeHint>();

const coreRowModelVersions = new WeakMap<object, number>();

type CoreRow = Row<TableFeatures, RowData>;

function createDataGridCoreRowModel<
  TFeatures extends TableFeatures,
  TData extends RowData,
>(): (table: Table<TFeatures, TData>) => () => RowModel<TFeatures, TData> {
  return (_table) => {
    const table = _table as unknown as Table<TableFeatures, RowData>;
    let previous: RowModel<TableFeatures, RowData> | null = null;
    let previousData: readonly RowData[] | null = null;
    return tableMemo({
      feature: 'coreRowModelsFeature',
      table: _table,
      fnName: 'table.getCoreRowModel',
      memoDeps: () => [table.options.data],
      fn: () => {
        const { data } = table.options;
        coreRowModelVersions.set(
          table,
          (coreRowModelVersions.get(table) ?? 0) + 1,
        );
        const hint = rowChangeHints.get(data);
        previous =
          previous && hint?.from === previousData
            ? getShiftedRowModel(table, previous, hint)
            : getCoreRowModel(table, previous);
        previousData = data;
        return previous as unknown as RowModel<TFeatures, TData>;
      },
      onAfterUpdate: skipFirstRun(() => {
        table_autoResetExpanded(table);
        table_autoResetPageIndex(table);
        table_autoResetSorting(table);
        table_autoResetCellSelection(table);
      }),
    });
  };
}

function getShiftedRowModel(
  table: Table<TableFeatures, RowData>,
  previous: RowModel<TableFeatures, RowData>,
  { removedIndexes, insertedIndexes }: RowChangeHint,
): RowModel<TableFeatures, RowData> {
  const { data } = table.options;
  const { rowsById } = previous;
  const rows: CoreRow[] = Array.from({ length: data.length });
  let previousIndex = 0;
  let removed = 0;
  let inserted = 0;

  const skipRemoved = () => {
    while (removedIndexes[removed] === previousIndex) {
      const gone = previous.rows[previousIndex];
      if (gone) delete rowsById[gone.id];
      removed++;
      previousIndex++;
    }
  };

  for (let index = 0; index < data.length; index++) {
    const originalRow = data[index];
    if (originalRow === undefined) continue;
    let row: CoreRow | undefined;
    if (insertedIndexes[inserted] === index) {
      inserted++;
    } else {
      skipRemoved();
      row = previous.rows[previousIndex++];
    }
    if (row && getIsReusableRow(row, originalRow)) {
      if (row.index !== index) row.index = index;
    } else {
      row = constructRow(
        table,
        table.getRowId(originalRow, index),
        originalRow,
        index,
        0,
      );
      rowsById[row.id] = row;
    }
    rows[index] = row;
  }
  skipRemoved();

  return { rows, flatRows: rows.slice(), rowsById };
}

function getIsReusableRow(row: CoreRow, originalRow: RowData) {
  return row.original === originalRow && !patchedRows.has(row);
}

function getCoreRowModel(
  table: Table<TableFeatures, RowData>,
  previous: RowModel<TableFeatures, RowData> | null,
): RowModel<TableFeatures, RowData> {
  const { data } = table.options;

  if (previous && previous.rows.length === data.length) {
    const rows = previous.rows.slice();
    const changedRows: CoreRow[] = [];
    let isSameShape = true;
    for (let i = 0; i < data.length; i++) {
      const originalRow = data[i];
      const previousRow = rows[i];
      if (originalRow === undefined || !previousRow) {
        isSameShape = false;
        break;
      }
      if (getIsReusableRow(previousRow, originalRow)) continue;
      const id = table.getRowId(originalRow, i);
      if (id !== previousRow.id) {
        isSameShape = false;
        break;
      }
      const row = constructRow(table, id, originalRow, i, 0);
      rows[i] = row;
      changedRows.push(row);
    }

    if (isSameShape) {
      const rowsById = previous.rowsById;
      for (const row of changedRows) rowsById[row.id] = row;
      return { rows, flatRows: rows.slice(), rowsById };
    }
  }

  const rowModel: RowModel<TableFeatures, RowData> = {
    rows: [],
    flatRows: [],
    rowsById: makeObjectMap<CoreRow>(),
  };

  const previousRows = previous?.rows ?? [];
  for (let i = 0; i < data.length; i++) {
    const originalRow = data[i];
    if (originalRow === undefined) continue;
    const previousRow = previousRows[i];
    const row =
      previousRow && getIsReusableRow(previousRow, originalRow)
        ? previousRow
        : constructRow(
            table,
            table.getRowId(originalRow, i),
            originalRow,
            i,
            0,
          );
    rowModel.flatRows.push(row);
    rowModel.rowsById[row.id] = row;
    rowModel.rows.push(row);
  }
  return rowModel;
}

export const dataGridRowModels = {
  patchedRows,
  rowChangeHints,
  coreRowModelVersions,
  createDataGridCoreRowModel,
};
