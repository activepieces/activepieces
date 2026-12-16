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
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import * as React from 'react';

import { DataGridDataCell } from '@/components/custom/data-grid/data-grid-data-cell';
import type { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type {
  OnScreenColumns,
  PinnedLayout,
  RowHeightValue,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { cn } from '@/lib/utils';

const EMPTY_CELL_SELECTION_BOUNDS: CellSelectionBounds[] = [];

interface DataGridRowContextValue {
  readOnlyColumnIds: Set<string>;
  rowMapRef: React.RefObject<Map<number, HTMLDivElement>>;
  headerRowCount: number;
  isRowSelectionEnabled: boolean;
  measureRow: ((node: HTMLDivElement | null) => void) | null;
  highlightedRowId: string | null;
}

interface DataGridRowProps<TData extends RowData> {
  row: Row<DataGridFeatures, TData>;
  leafColumns: Column<DataGridFeatures, TData>[];
  virtualItem: VirtualItem;
  onScreenColumns: OnScreenColumns | null;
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
    prev.onScreenColumns === next.onScreenColumns &&
    prev.isScrolling === next.isScrolling,
) as typeof DataGridRowImpl;

function DataGridRowImpl<TData extends RowData>({
  row,
  leafColumns: _leafColumns,
  virtualItem,
  ...props
}: DataGridRowProps<TData>) {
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
          rowId={row.id}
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
  const cellSelectionBounds = table.getHasCellRangeSelection()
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
        : dataGridSelection.getRowCellSelectionKey(
            cellSelectionBounds,
            rowIndex,
          ),
    isRowSelected,
  };
}

function getHasKeys(object: object) {
  for (const _ in object) return true;
  return false;
}

interface DataGridRowContentProps<TData extends RowData>
  extends Omit<DataGridRowProps<TData>, 'row' | 'leafColumns'> {
  rowId: string;
  rowState: RowState<TData>;
}

function DataGridRowContent<TData extends RowData>({
  rowId,
  virtualItem,
  onScreenColumns,
  rowState,
  isScrolling,
}: DataGridRowContentProps<TData>) {
  const {
    readOnlyColumnIds,
    rowMapRef,
    headerRowCount,
    isRowSelectionEnabled,
    measureRow,
    highlightedRowId,
  } = useDataGridRowContext();
  const virtualRowIndex = virtualItem.index;
  const isRowHighlighted = highlightedRowId === rowId;
  const {
    visibleCells,
    rowHeight,
    focusedColumnId,
    editingColumnId,
    cellSelectionKey,
    isRowSelected,
  } = rowState;

  const onRowChange = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (node) {
        rowMapRef.current.set(virtualRowIndex, node);
      } else {
        rowMapRef.current.delete(virtualRowIndex);
      }
      measureRow?.(node);
    },
    [virtualRowIndex, rowMapRef, measureRow],
  );

  return (
    <div
      role="row"
      aria-rowindex={headerRowCount + virtualRowIndex + 1}
      aria-selected={isRowSelectionEnabled ? isRowSelected : undefined}
      data-index={virtualRowIndex}
      data-slot="data-grid-row"
      data-highlighted={isRowHighlighted ? '' : undefined}
      tabIndex={-1}
      ref={onRowChange}
      className="group/row absolute flex w-full"
      style={{
        [rowHeight === 'auto'
          ? 'minHeight'
          : 'height']: `${dataGridColumnLayout.getRowHeightValue(rowHeight)}px`,
        transform: `translateY(${virtualItem.start}px)`,
      }}
    >
      {dataGridColumnLayout
        .getOnScreenColumnsWithSpacers(visibleCells, onScreenColumns)
        .map((entry) => {
          if (entry.type === 'spacer') {
            return (
              <div
                key={entry.key}
                aria-hidden="true"
                className="shrink-0 border-b"
                style={{ width: entry.size }}
              />
            );
          }

          const { item: cell, colIndex: columnIndex } = entry;
          const columnId = cell.column.id;
          if (cell.column.columnDef.meta?.hideCells) {
            return null;
          }

          const isCellFocused = focusedColumnId === columnId;
          const isCellEditing = editingColumnId === columnId;
          const isCellSelected =
            cellSelectionKey !== '' && cell.getIsSelected();
          const isNonSelectableCell =
            !dataGridColumnLayout.getIsSelectableColumn(cell.column);

          const { pinned, pinnedOffset } = dataGridColumnLayout.getPinnedLayout(
            cell.column,
          );

          if (isNonSelectableCell) {
            const isSelectColumn = columnId === 'select';

            return (
              <DataGridNonSelectableCell
                key={columnId}
                cell={cell}
                columnIndex={columnIndex}
                width={dataGridColumnLayout.getColumnSizeVar(columnId)}
                isFocused={isCellFocused}
                isRowTinted={isRowSelected || isRowHighlighted}
                showEndBorder={
                  !isSelectColumn && columnIndex !== visibleCells.length - 1
                }
                showBottomBorder={isSelectColumn}
                pinned={pinned}
                pinnedOffset={pinnedOffset}
              />
            );
          }

          return (
            <DataGridDataCell
              key={columnId}
              cell={cell}
              columnIndex={columnIndex}
              width={dataGridColumnLayout.getColumnSizeVar(columnId)}
              rowHeight={rowHeight}
              isFocused={isCellFocused}
              isEditing={isCellEditing}
              isSelected={isCellSelected}
              isRowHighlighted={isRowHighlighted}
              readOnly={readOnlyColumnIds.has(columnId)}
              pinned={pinned}
              pinnedOffset={pinnedOffset}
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

interface DataGridNonSelectableCellProps<TData extends RowData>
  extends PinnedLayout {
  cell: Cell<DataGridFeatures, TData>;
  columnIndex: number;
  width: string;
  isFocused: boolean;
  isRowTinted: boolean;
  showEndBorder: boolean;
  showBottomBorder: boolean;
}

const DataGridNonSelectableCell = React.memo(
  DataGridNonSelectableCellImpl,
) as typeof DataGridNonSelectableCellImpl;

function DataGridNonSelectableCellImpl<TData extends RowData>({
  cell,
  columnIndex,
  width,
  isFocused,
  isRowTinted,
  showEndBorder,
  showBottomBorder,
  pinned,
  pinnedOffset,
}: DataGridNonSelectableCellProps<TData>) {
  'use no memo';
  const onFocus = React.useCallback(() => {
    const { table, row, column } = cell;
    const ranges = table.atoms.cellSelection.get();
    const focusedCell = dataGridSelection.getFocusedCellPosition(ranges);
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
      data-non-selectable=""
      data-row-id={cell.row.id}
      data-column-id={cell.column.id}
      data-focused={isFocused ? '' : undefined}
      tabIndex={-1}
      onFocus={onFocus}
      className={cn('px-3 pt-1.75 pb-2 outline-none', {
        'border-e': showEndBorder,
        'border-b': showBottomBorder,
        'bg-gray-1': !isRowTinted,
        [dataGridColumnLayout.CELL_TINTS.tinted]: isRowTinted,
        [dataGridColumnLayout.CELL_TINTS.selected]: isRowTinted,
      })}
      style={dataGridColumnLayout.getCellLayoutStyle({
        width,
        pinned,
        pinnedOffset,
      })}
    >
      {flexRender(cell.column.columnDef.cell, cell.getContext())}
    </div>
  );
}

export function DataGridPlaceholderRows<TData extends RowData>({
  table,
  count,
  onRowAdd,
}: Pick<ReturnType<typeof useDataGrid<TData>>, 'table'> & {
  count: number;
  onRowAdd: () => void;
}) {
  const columns = dataGridColumnLayout
    .getColumnsInScreenOrder(table)
    .filter((column) => !column.columnDef.meta?.hideCells);
  const labelColumnId = columns.find((column) => column.id !== 'select')?.id;
  return (
    <div data-slot="data-grid-placeholder-rows" className="grid">
      {Array.from({ length: count }, (_, index) => (
        <button
          key={index}
          type="button"
          tabIndex={-1}
          aria-label={t('New record')}
          data-testid="data-grid-placeholder-row"
          className="group/placeholder flex text-start hover:bg-gray-2"
          style={{ height: `${table.getRowSize()}px` }}
          onClick={onRowAdd}
        >
          {columns.map((column) => (
            <div
              key={column.id}
              className="flex shrink-0 items-center border-e border-b px-3 text-sm text-gray-11"
              style={{
                width: dataGridColumnLayout.getColumnSizeVar(column.id),
              }}
            >
              {column.id === labelColumnId && (
                <span className="flex items-center gap-2 opacity-0 group-hover/placeholder:opacity-100">
                  <Plus className="size-3.5" />
                  {t('New record')}
                </span>
              )}
            </div>
          ))}
        </button>
      ))}
    </div>
  );
}

export const DataGridRowContext =
  React.createContext<DataGridRowContextValue | null>(null);
