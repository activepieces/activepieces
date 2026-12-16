'use client';

import { type Cell, flexRender, type RowData } from '@tanstack/react-table';
import * as React from 'react';

import { DataGridCell } from '@/components/custom/data-grid/data-grid-cell';
import { EditorCell } from '@/components/custom/data-grid/data-grid-cell-editor';
import { DataGridCellPreview } from '@/components/custom/data-grid/data-grid-cell-preview';
import {
  DateCell,
  LongTextCell,
  NumberCell,
  SelectCell,
} from '@/components/custom/data-grid/data-grid-cell-variants';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { DataGridCellProps } from '@/components/custom/data-grid/lib/data-grid-types';

interface DataGridDataCellProps<TData extends RowData>
  extends DataGridCellProps<TData> {
  isScrolling: boolean;
}

export const DataGridDataCell = React.memo(
  DataGridDataCellImpl,
  (prev, next) => {
    if (prev.isScrolling && !next.isScrolling) return false;
    if (prev.columnIndex !== next.columnIndex) return false;
    if (prev.isFocused !== next.isFocused) return false;
    if (prev.isEditing !== next.isEditing) return false;
    if (prev.isSelected !== next.isSelected) return false;
    if (prev.isRowHighlighted !== next.isRowHighlighted) return false;
    if (prev.readOnly !== next.readOnly) return false;
    if (prev.rowHeight !== next.rowHeight) return false;
    if (prev.width !== next.width) return false;
    if (prev.pinned !== next.pinned) return false;
    if (prev.pinnedOffset !== next.pinnedOffset) return false;
    if (prev.cell.row.id !== next.cell.row.id) return false;
    if (prev.cell.column.id !== next.cell.column.id) return false;
    if (prev.cell.column.columnDef.cell !== next.cell.column.columnDef.cell) {
      return false;
    }
    if (prev.cell.column.columnDef.meta !== next.cell.column.columnDef.meta) {
      return false;
    }
    const meta = next.cell.column.columnDef.meta;
    if (
      meta?.editor ||
      dataGridColumnLayout.getHasCustomCell(next.cell.column)
    ) {
      return prev.cell.row.original === next.cell.row.original;
    }
    return prev.cell.getValue() === next.cell.getValue();
  },
) as typeof DataGridDataCellImpl;

function DataGridDataCellImpl<TData extends RowData>({
  isScrolling,
  ...cellProps
}: DataGridDataCellProps<TData>) {
  const meta = cellProps.cell.column.columnDef.meta;
  const props: DataGridCellProps<TData> = {
    ...cellProps,
    rowHeight:
      cellProps.rowHeight === 'auto' && meta?.wrap === false
        ? 'short'
        : cellProps.rowHeight,
  };
  const { cell } = props;
  const hasCustomCell = dataGridColumnLayout.getHasCustomCell(cell.column);

  const rowId = cell.row.id;
  const [isPreview, setIsPreview] = React.useState(isScrolling);
  const [prevRowId, setPrevRowId] = React.useState(rowId);
  if (rowId !== prevRowId) {
    setPrevRowId(rowId);
    if (isScrolling && !isPreview) setIsPreview(true);
  }
  if (isPreview && !isScrolling) setIsPreview(false);

  if (meta?.editor) {
    return (
      <EditorCell key={rowId} {...props}>
        {dataGridColumnLayout.getHasCustomCellContent(cell.column) ? (
          <DataGridCustomCellContent cell={cell} />
        ) : null}
      </EditorCell>
    );
  }

  if (isPreview && !props.isFocused && !props.isEditing && !hasCustomCell) {
    return (
      <DataGridCellPreview
        cell={cell}
        columnIndex={props.columnIndex}
        width={props.width}
        rowHeight={props.rowHeight}
        isSelected={props.isSelected}
        isRowHighlighted={props.isRowHighlighted}
        readOnly={props.readOnly}
        pinned={props.pinned}
        pinnedOffset={props.pinnedOffset}
      />
    );
  }

  if (hasCustomCell) {
    return (
      <DataGridCell key={rowId} {...props}>
        <DataGridCustomCellContent cell={cell} />
      </DataGridCell>
    );
  }

  const variant = cell.column.columnDef.meta?.variant ?? 'long-text';

  let Comp: React.ComponentType<DataGridCellProps<TData>>;

  switch (variant) {
    case 'number':
      Comp = NumberCell;
      break;
    case 'select':
      Comp = SelectCell;
      break;
    case 'date':
    case 'datetime':
      Comp = DateCell;
      break;
    case 'long-text':
      Comp = LongTextCell;
      break;
  }

  return <Comp key={rowId} {...props} />;
}

interface DataGridCustomCellContentProps<TData extends RowData> {
  cell: Cell<DataGridFeatures, TData>;
}

const DataGridCustomCellContent = React.memo(
  DataGridCustomCellContentImpl,
) as typeof DataGridCustomCellContentImpl;

function DataGridCustomCellContentImpl<TData extends RowData>({
  cell: cellProp,
}: DataGridCustomCellContentProps<TData>) {
  'use no memo';
  const cell = useUpdatedCell(cellProp);

  return flexRender(cell.column.columnDef.cell, cell.getContext());
}

function useUpdatedCell<TData extends RowData>(
  cell: Cell<DataGridFeatures, TData>,
) {
  'use no memo';
  const { table } = cell;
  const rowId = cell.row.id;
  const columnId = cell.column.id;
  const [updateCount, onCellUpdate] = React.useReducer(
    (count: number) => count + 1,
    0,
  );

  React.useEffect(
    () => table.subscribeCell(rowId, columnId, onCellUpdate),
    [table, rowId, columnId],
  );

  if (updateCount === 0) return cell;

  return (
    table.getRowModel().rowsById[rowId]?.getAllCellsByColumnId()[columnId] ??
    cell
  );
}
