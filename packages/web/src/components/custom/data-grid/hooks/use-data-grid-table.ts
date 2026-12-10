import {
  type CellSelectionState,
  type ColumnDef,
  type ColumnVisibilityState,
  functionalUpdate,
  makeStateUpdater,
  type RowData,
  type RowSelectionState,
  type Table,
  type TableOptions,
  type TableState,
  type Updater,
  useTable,
} from '@tanstack/react-table';
import * as React from 'react';
import { toast } from 'sonner';

import type { EditSession } from '@/components/custom/data-grid/hooks/use-data-grid-screen-reader-a11y';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import {
  type DataGridFeatures,
  dataGridFeatures,
} from '@/components/custom/data-grid/lib/data-grid-features';
import {
  dataGridScreenReaderA11y,
  type DataGridMessages,
} from '@/components/custom/data-grid/lib/data-grid-screen-reader-a11y';
import type {
  CellPosition,
  ClipboardNotice,
  DataChangeDetails,
} from '@/components/custom/data-grid/lib/data-grid-types';

const MIN_COLUMN_SIZE = 60;
const MAX_COLUMN_SIZE = 800;

function useDataGridTable<TData extends RowData>({
  data,
  columns,
  props,
  propsRef,
  dataPropRef,
  setPendingEdit,
  tableRef,
  messagesRef,
  editSessionRef,
  focusCellElement,
  getFocusedCell,
  getNavigableColumnIds,
  getIsSelectableColumnId,
}: UseDataGridTableParams<TData>) {
  const stableProps = useStableProps(props, propsRef);

  const onDataChange = React.useCallback(
    (nextData: TData[], details: DataChangeDetails<TData>) => {
      setPendingEdit({ from: dataPropRef.current, to: nextData });
      propsRef.current.onDataChange?.(nextData, details);

      const { reason, changes } = details;
      const firstChange = changes[0];
      const lastChange = changes.at(-1);
      const getChangedColumnLabel = () => {
        if (!firstChange) return null;
        const { columnId } = firstChange;
        const column = changes.every((change) => change.columnId === columnId)
          ? tableRef.current?.getColumn(columnId)
          : undefined;
        return column ? dataGridColumnLayout.getColumnLabel(column) : null;
      };

      if (reason === 'undo' || reason === 'redo') {
        const message = dataGridScreenReaderA11y.getUndoRedoMessage(
          messagesRef.current,
          reason,
          {
            cellCount: changes.length,
            columnLabel: getChangedColumnLabel(),
            addedRowCount: (reason === 'undo'
              ? details.removedRows
              : details.addedRows
            ).length,
            removedRowCount: (reason === 'undo'
              ? details.addedRows
              : details.removedRows
            ).length,
          },
        );
        if (message) dataGridScreenReaderA11y.announce(message);
        return;
      }

      if (reason !== 'edit' || !firstChange || !lastChange) return;

      const editSession = editSessionRef.current;
      if (
        editSession &&
        changes.every(
          (change) =>
            change.rowId === editSession.rowId &&
            change.columnId === editSession.columnId,
        )
      ) {
        editSession.previousValue ??= { value: firstChange.previousValue };
        editSession.newValue = lastChange.newValue;
        return;
      }

      dataGridScreenReaderA11y.announce(
        messagesRef.current.cellsEdited(
          changes.length,
          getChangedColumnLabel(),
        ),
      );
    },
    [
      dataPropRef,
      propsRef,
      messagesRef,
      editSessionRef,
      setPendingEdit,
      tableRef,
    ],
  );

  const onColumnVisibilityChange = React.useCallback(
    (updater: Updater<ColumnVisibilityState>) => {
      const currentTable = tableRef.current;
      if (!currentTable) return;
      makeStateUpdater('columnVisibility', currentTable)(updater);

      const focusedColumnId = getFocusedCell()?.columnId;
      if (
        focusedColumnId &&
        currentTable.atoms.columnVisibility.get()[focusedColumnId] === false
      ) {
        currentTable.resetCellSelection(true);
        currentTable.setEditingCell(null);
      }

      propsRef.current.onColumnVisibilityChange?.(updater);
    },
    [propsRef, getFocusedCell, tableRef],
  );

  const onRowSelectionChange = React.useCallback(
    (updater: Updater<RowSelectionState>) => {
      const currentTable = tableRef.current;
      if (!currentTable) return;
      const newRowSelection = functionalUpdate(
        updater,
        currentTable.atoms.rowSelection.get(),
      );

      const firstColumnId = getNavigableColumnIds()[0];
      const lastColumnId = getNavigableColumnIds().at(-1);
      const rows = currentTable.getRowModel().rows;
      const ranges: CellSelectionState = [];

      if (firstColumnId && lastColumnId) {
        let runStartRowId: string | null = null;
        for (let rowIndex = 0; rowIndex <= rows.length; rowIndex++) {
          const row = rows[rowIndex];
          const isSelected = row ? !!newRowSelection[row.id] : false;

          if (isSelected && row && runStartRowId === null) {
            runStartRowId = row.id;
          } else if (!isSelected && runStartRowId !== null) {
            const runEndRowId = rows[rowIndex - 1]?.id ?? runStartRowId;
            ranges.push({
              anchorRowId: runStartRowId,
              anchorColumnId: firstColumnId,
              focusRowId: runEndRowId,
              focusColumnId: lastColumnId,
            });
            runStartRowId = null;
          }
        }
      }

      const focusedCell = getFocusedCell();
      const isNonSelectableCellFocused =
        focusedCell !== null && !getIsSelectableColumnId(focusedCell.columnId);
      if (focusedCell) {
        ranges.push({
          anchorRowId: focusedCell.rowId,
          anchorColumnId: focusedCell.columnId,
          focusRowId: focusedCell.rowId,
          focusColumnId: focusedCell.columnId,
        });
      }

      makeStateUpdater('rowSelection', currentTable)(newRowSelection);
      currentTable.setCellSelection(ranges);
      if (!isNonSelectableCellFocused) {
        currentTable.setEditingCell(null);
      }
    },
    [getNavigableColumnIds, getIsSelectableColumnId, getFocusedCell, tableRef],
  );

  const defaultColumn: Partial<ColumnDef<DataGridFeatures, TData>> =
    React.useMemo(
      () => ({
        minSize: MIN_COLUMN_SIZE,
        maxSize: MAX_COLUMN_SIZE,
        cell: dataGridColumnLayout.renderDefaultCell,
      }),
      [],
    );

  const tableOptions = React.useMemo<
    TableOptions<DataGridFeatures, TData>
  >(() => {
    return {
      ...stableProps,
      onCellFocus: (cell) => focusCellElement(cell),
      onClipboardNotice: (notice) => {
        if (notice.paste) {
          dataGridScreenReaderA11y.announce(
            messagesRef.current.cellsPasted(notice.paste),
          );
        }
        toastClipboardNotice(notice);
      },
      features: dataGridFeatures,
      data,
      onDataChange,
      columns,
      defaultColumn,
      autoResetCellSelection: false,
      onRowSelectionChange,
      onColumnVisibilityChange,
      columnResizeMode: 'onChange',
    };
  }, [
    stableProps,
    messagesRef,
    focusCellElement,
    data,
    onDataChange,
    columns,
    defaultColumn,
    onRowSelectionChange,
    onColumnVisibilityChange,
  ]);

  const table = useTable(tableOptions, selectTableState);
  table.getCoreRowModel();

  React.useEffect(
    () => () => {
      const currentTable = tableRef.current;
      if (!currentTable) return;
      currentTable.commitCellUpdates();
    },
    [tableRef],
  );

  if (tableRef.current === null) {
    tableRef.current = table;
  }

  const columnSizeVars = React.useMemo(() => {
    const headers = table.getFlatHeaders();
    const colSizes: { [key: string]: number } = {};
    for (const header of headers) {
      colSizes[`--header-${header.id}-size`] = header.getSize();
      colSizes[`--col-${header.column.id}-size`] = header.column.getSize();
    }
    return colSizes;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the table is stable, so its columns and layout state invalidate the sizes
  }, [
    columns,
    table.state.columnOrder,
    table.state.columnPinning,
    table.state.columnResizing,
    table.state.columnSizing,
    table.state.columnVisibility,
  ]);

  return { table, columnSizeVars };
}

let nextObjectId = 0;
const objectIds = new WeakMap<object, number>();

function useStableProps<TProps extends object>(
  props: TProps,
  propsRef: React.RefObject<TProps>,
): TProps {
  let propsKey = '';
  for (const [name, value] of Object.entries(props)) {
    let valueKey = `${typeof value}${String(value)}`;
    if (typeof value === 'function') {
      valueKey = 'fn';
    } else if (typeof value === 'object' && value !== null) {
      let id = objectIds.get(value);
      if (id === undefined) {
        id = nextObjectId++;
        objectIds.set(value, id);
      }
      valueKey = `obj${id}`;
    }
    propsKey += `${name}:${valueKey}\u0000`;
  }

  return React.useMemo(() => {
    const stableProps = { ...props };
    for (const [key, value] of Object.entries(props)) {
      if (typeof value !== 'function') continue;
      Reflect.set(stableProps, key, (...args: unknown[]) => {
        const callback: unknown = Reflect.get(propsRef.current, key);
        if (typeof callback === 'function') return callback(...args);
      });
    }
    return stableProps;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- callbacks read `propsRef`, so only non-function prop changes rebuild
  }, [propsKey]);
}

function selectTableState(state: TableState<DataGridFeatures>) {
  return {
    rowHeight: state.rowHeight,
    sorting: state.sorting,
    columnVisibility: state.columnVisibility,
    columnPinning: state.columnPinning,
    columnOrder: state.columnOrder,
    columnSizing: state.columnSizing,
    columnResizing: state.columnResizing,
  };
}

function toastClipboardNotice({ variant, message }: ClipboardNotice) {
  switch (variant) {
    case 'success':
      return;
    case 'error':
      toast.error(message);
  }
}

type DataGridTableProps<TData extends RowData> = Omit<
  TableOptions<DataGridFeatures, TData>,
  'features' | 'data' | 'columns'
>;

type UseDataGridTableParams<TData extends RowData> = {
  data: TableOptions<DataGridFeatures, TData>['data'];
  columns: TableOptions<DataGridFeatures, TData>['columns'];
  props: DataGridTableProps<TData>;
  propsRef: React.RefObject<DataGridTableProps<TData>>;
  dataPropRef: React.RefObject<TableOptions<DataGridFeatures, TData>['data']>;
  setPendingEdit: React.Dispatch<
    React.SetStateAction<{
      from: readonly TData[];
      to: TData[];
    } | null>
  >;
  tableRef: React.RefObject<Table<DataGridFeatures, TData> | null>;
  messagesRef: React.RefObject<DataGridMessages>;
  editSessionRef: React.RefObject<EditSession | null>;
  focusCellElement: (cell: CellPosition, shouldScroll?: boolean) => void;
  getFocusedCell: () => CellPosition | null;
  getNavigableColumnIds: () => string[];
  getIsSelectableColumnId: (columnId: string) => boolean;
};

export { useDataGridTable };
