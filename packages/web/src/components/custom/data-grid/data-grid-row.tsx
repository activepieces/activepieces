'use client';

import {
  type Cell,
  type CellSelectionBounds,
  type Column,
  flexRender,
  type Row,
  type RowData,
  Subscribe,
  type Table,
  type TableState,
} from '@tanstack/react-table';
import type { VirtualItem } from '@tanstack/react-virtual';
import * as React from 'react';

import { DataGridDataCell } from '@/components/custom/data-grid/data-grid-data-cell';
import { useComposedRefs } from '@/components/custom/data-grid/lib/compose-refs';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type {
  CellPresence,
  ColumnWindow,
  RowHeightValue,
} from '@/components/custom/data-grid/lib/data-grid-types';
import {
  CELL_TINTS,
  getCellLayoutStyle,
  getColumnSizeVar,
  getFocusedCellPosition,
  getIsDataColumn,
  getRowCellSelectionKey,
  getRowHeightValue,
  getWindowedColumns,
} from '@/components/custom/data-grid/lib/data-grid-utils';
import { cn } from '@/lib/utils';

const EMPTY_CELL_SELECTION_BOUNDS: CellSelectionBounds[] = [];

interface DataGridRowContextValue {
  stretchColumns: boolean;
  readOnlyColumnIds: Set<string>;
  rowMapRef: React.RefObject<Map<number, HTMLDivElement>>;
  headerRowCount: number;
  isRowSelectionEnabled: boolean;
}

export const DataGridRowContext =
  React.createContext<DataGridRowContextValue | null>(null);

interface DataGridRowProps<TData extends RowData>
  extends React.ComponentProps<'div'> {
  row: Row<DataGridFeatures, TData>;
  leafColumns: Column<DataGridFeatures, TData>[];
  virtualItem: VirtualItem;
  columnWindow: ColumnWindow | null;
  isScrolling: boolean;
}

export const DataGridRow = React.memo(
  DataGridRowImpl,
  (prev, next) =>
    prev.row.id === next.row.id &&
    prev.row.original === next.row.original &&
    prev.leafColumns === next.leafColumns &&
    prev.virtualItem.index === next.virtualItem.index &&
    prev.virtualItem.start === next.virtualItem.start &&
    prev.columnWindow === next.columnWindow &&
    prev.isScrolling === next.isScrolling,
) as typeof DataGridRowImpl;

function DataGridRowImpl<TData extends RowData>({
  row,
  leafColumns: _leafColumns,
  virtualItem,
  ...props
}: DataGridRowProps<TData>) {
  // Re-renders on `leafColumns` changes so the selector re-reads the row's cells.
  'use no memo';
  const table = row.table;
  const rowIndex = virtualItem.index;

  return (
    <Subscribe
      source={table.store}
      selector={(state) => selectRowState(table, state, row, rowIndex)}
    >
      {(rowState) => (
        <DataGridRowContent
          virtualItem={virtualItem}
          rowState={rowState}
          {...props}
        />
      )}
    </Subscribe>
  );
}

interface RowState<TData extends RowData> {
  visibleCells: Cell<DataGridFeatures, TData>[];
  rowHeight: RowHeightValue;
  focusedColumnId: string | null;
  editingColumnId: string | null;
  cellSelectionKey: string;
  searchMatchColumns: Set<string> | null;
  activeSearchColumnId: string | null;
  presenceColumns: Map<string, CellPresence> | null;
  isRowSelected: boolean;
}

function selectRowState<TData extends RowData>(
  table: Table<DataGridFeatures, TData>,
  state: TableState<DataGridFeatures>,
  row: Row<DataGridFeatures, TData>,
  rowIndex: number,
): RowState<TData> {
  const rowId = row.id;
  const activeRange = state.cellSelection[state.cellSelection.length - 1];
  const editingCell = state.editingCell;
  const activeSearchMatch = table.getActiveSearchMatch();
  const cellSelectionBounds =
    table.options.enableSingleCellSelection || table.getHasCellRangeSelection()
      ? table.getCellSelectionBounds()
      : EMPTY_CELL_SELECTION_BOUNDS;
  const isRowSelected = !!state.rowSelection[rowId];
  const currentRow = table.getRowModel().rows[rowIndex];

  return {
    visibleCells: (currentRow?.id === rowId
      ? currentRow
      : row
    ).getVisibleCells(),
    rowHeight: state.rowHeight,
    focusedColumnId:
      state.focusedHeaderColumnId === null && activeRange?.anchorRowId === rowId
        ? activeRange.anchorColumnId
        : null,
    editingColumnId: editingCell?.rowId === rowId ? editingCell.columnId : null,
    cellSelectionKey:
      !isRowSelected && getHasKeys(state.rowSelection)
        ? ''
        : getRowCellSelectionKey(cellSelectionBounds, rowIndex),
    searchMatchColumns: table.getSearchMatchesByRowId().get(rowId) ?? null,
    activeSearchColumnId:
      activeSearchMatch?.rowId === rowId ? activeSearchMatch.columnId : null,
    presenceColumns: table.getCellPresenceByRowId().get(rowId) ?? null,
    isRowSelected,
  };
}

function getHasKeys(object: object) {
  for (const _ in object) return true;
  return false;
}

interface DataGridRowContentProps<TData extends RowData>
  extends Omit<DataGridRowProps<TData>, 'row' | 'leafColumns'> {
  rowState: RowState<TData>;
}

function DataGridRowContent<TData extends RowData>({
  ref,
  virtualItem,
  columnWindow,
  rowState,
  isScrolling,
  className,
  style,
  ...props
}: DataGridRowContentProps<TData>) {
  const {
    stretchColumns,
    readOnlyColumnIds,
    rowMapRef,
    headerRowCount,
    isRowSelectionEnabled,
  } = useDataGridRowContext();
  const virtualRowIndex = virtualItem.index;
  const {
    visibleCells,
    rowHeight,
    focusedColumnId,
    editingColumnId,
    cellSelectionKey,
    searchMatchColumns,
    activeSearchColumnId,
    presenceColumns,
    isRowSelected,
  } = rowState;

  const onRowChange = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (node) {
        rowMapRef.current.set(virtualRowIndex, node);
      } else {
        rowMapRef.current.delete(virtualRowIndex);
      }
    },
    [virtualRowIndex, rowMapRef],
  );

  const rowRef = useComposedRefs(ref, onRowChange);

  return (
    <div
      role="row"
      aria-rowindex={headerRowCount + virtualRowIndex + 1}
      aria-selected={isRowSelectionEnabled ? isRowSelected : undefined}
      data-index={virtualRowIndex}
      data-slot="data-grid-row"
      tabIndex={-1}
      {...props}
      ref={rowRef}
      className={cn('absolute flex w-full border-b', className)}
      style={{
        height: `${getRowHeightValue(rowHeight)}px`,
        transform: `translateY(${virtualItem.start}px)`,
        ...style,
      }}
    >
      {getWindowedColumns(visibleCells, columnWindow).map((entry) => {
        if (entry.type === 'spacer') {
          return (
            <div
              key={entry.key}
              aria-hidden="true"
              className="shrink-0"
              style={{ width: entry.size }}
            />
          );
        }

        const { item: cell, colIndex: columnIndex } = entry;
        const columnId = cell.column.id;

        const isCellFocused = focusedColumnId === columnId;
        const isCellEditing = editingColumnId === columnId;
        const isCellSelected = cellSelectionKey !== '' && cell.getIsSelected();
        const isUtilityCell = !getIsDataColumn(cell.column);

        const isSearchMatch = searchMatchColumns?.has(columnId) ?? false;
        const isActiveSearchMatch = activeSearchColumnId === columnId;

        if (isUtilityCell) {
          const isSelectColumn = columnId === 'select';

          return (
            <DataGridUtilityCell
              key={columnId}
              cell={cell}
              columnIndex={columnIndex}
              width={getColumnSizeVar(columnId)}
              isFocused={isCellFocused}
              isRowSelected={isRowSelected}
              grow={stretchColumns && !isSelectColumn}
              showEndBorder={!isSelectColumn}
            />
          );
        }

        return (
          <DataGridDataCell
            key={columnId}
            cell={cell}
            columnIndex={columnIndex}
            width={getColumnSizeVar(columnId)}
            rowHeight={rowHeight}
            isFocused={isCellFocused}
            isEditing={isCellEditing}
            isSelected={isCellSelected}
            isSearchMatch={isSearchMatch}
            isActiveSearchMatch={isActiveSearchMatch}
            presence={presenceColumns?.get(columnId) ?? null}
            readOnly={readOnlyColumnIds.has(columnId)}
            grow={stretchColumns}
            isScrolling={isScrolling}
          />
        );
      })}
    </div>
  );
}

function useDataGridRowContext() {
  const context = React.use(DataGridRowContext);
  if (!context) {
    throw new Error('`DataGridRow` must be rendered within `DataGrid`');
  }
  return context;
}

interface DataGridUtilityCellProps<TData extends RowData> {
  cell: Cell<DataGridFeatures, TData>;
  columnIndex: number;
  width: string;
  isFocused: boolean;
  isRowSelected: boolean;
  grow: boolean;
  showEndBorder: boolean;
}

const DataGridUtilityCell = React.memo(
  DataGridUtilityCellImpl,
) as typeof DataGridUtilityCellImpl;

function DataGridUtilityCellImpl<TData extends RowData>({
  cell,
  columnIndex,
  width,
  isFocused,
  isRowSelected,
  grow,
  showEndBorder,
}: DataGridUtilityCellProps<TData>) {
  // Utility renderers read row state, like selection, through the stable `cell`.
  'use no memo';
  const onFocus = React.useCallback(() => {
    const { table, row, column } = cell;
    const ranges = table.atoms.cellSelection.get();
    const focusedCell = getFocusedCellPosition(ranges);
    if (focusedCell?.rowId === row.id && focusedCell.columnId === column.id) {
      return;
    }

    if (table.getHasRowSelection()) {
      table.setCellSelection([
        ...ranges.slice(0, -1),
        {
          anchorRowId: row.id,
          anchorColumnId: column.id,
          focusRowId: row.id,
          focusColumnId: column.id,
        },
      ]);
      return;
    }

    table.setFocusedCell(row.id, column.id);
  }, [cell]);

  return (
    <div
      role="gridcell"
      aria-colindex={columnIndex + 1}
      data-slot="data-grid-cell"
      data-utility=""
      data-row-id={cell.row.id}
      data-column-id={cell.column.id}
      data-focused={isFocused ? '' : undefined}
      tabIndex={-1}
      onFocus={onFocus}
      className={cn('h-full px-3 pt-1.75 pb-2 outline-none', {
        grow,
        'border-e': showEndBorder,
        'bg-gray-1': !isRowSelected,
        [CELL_TINTS.tinted]: isRowSelected,
        [CELL_TINTS.selected]: isRowSelected,
        'ring-1 ring-gray-8 ring-inset': isFocused,
      })}
      style={getCellLayoutStyle({ width })}
    >
      {flexRender(cell.column.columnDef.cell, cell.getContext())}
    </div>
  );
}
