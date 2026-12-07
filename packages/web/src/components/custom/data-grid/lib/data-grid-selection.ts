import type {
  CellSelectionBounds,
  CellSelectionState,
  RowData,
  Table,
} from '@tanstack/react-table';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { CellPosition } from '@/components/custom/data-grid/lib/data-grid-types';

const CELL_KEY_SEPARATOR = '\u001f';

function getCellKey(rowId: string, columnId: string) {
  return `${rowId}${CELL_KEY_SEPARATOR}${columnId}`;
}

function getRowCellSelectionKey(
  bounds: CellSelectionBounds[],
  rowIndex: number,
) {
  let key = '';
  for (const bound of bounds) {
    if (rowIndex < bound.minRowIndex || rowIndex > bound.maxRowIndex) continue;
    key += `${bound.minColumnIndex}:${bound.maxColumnIndex},`;
  }
  return key;
}

function getFocusedCellPosition(
  ranges: CellSelectionState,
): CellPosition | null {
  const range = getActiveCellRange(ranges);
  return range
    ? { rowId: range.anchorRowId, columnId: range.anchorColumnId }
    : null;
}

function getSelectionEdgePosition(
  ranges: CellSelectionState,
): CellPosition | null {
  const range = getActiveCellRange(ranges);
  return range
    ? { rowId: range.focusRowId, columnId: range.focusColumnId }
    : null;
}

function getHasCellRangeSelection(ranges: CellSelectionState) {
  const range = getActiveCellRange(ranges);
  if (!range) return false;

  return (
    ranges.length > 1 ||
    range.anchorRowId !== range.focusRowId ||
    range.anchorColumnId !== range.focusColumnId
  );
}

function getRowDisplayIndex<TData extends RowData>(
  table: Table<DataGridFeatures, TData>,
  rowId: string,
) {
  return table.getRowModel().rowsById[rowId]?.getDisplayIndex() ?? -1;
}

function getTabTargetCell({
  rowIndex,
  columnId,
  columnIds,
  rowCount,
  isBackward,
  getIsColumnTabbable,
}: {
  rowIndex: number;
  columnId: string;
  columnIds: string[];
  rowCount: number;
  isBackward: boolean;
  getIsColumnTabbable: (columnId: string) => boolean;
}): { rowIndex: number; columnId: string } | null {
  const colIndex = columnIds.indexOf(columnId);
  if (colIndex === -1 || !columnIds.some(getIsColumnTabbable)) return null;

  const step = isBackward ? -1 : 1;
  let nextRowIndex = rowIndex;
  let nextColIndex = colIndex;

  for (;;) {
    nextColIndex += step;
    if (nextColIndex >= columnIds.length) {
      nextColIndex = 0;
      nextRowIndex++;
    } else if (nextColIndex < 0) {
      nextColIndex = columnIds.length - 1;
      nextRowIndex--;
    }

    if (nextRowIndex < 0 || nextRowIndex >= rowCount) return null;

    const nextColumnId = columnIds[nextColIndex];
    if (nextColumnId && getIsColumnTabbable(nextColumnId)) {
      return { rowIndex: nextRowIndex, columnId: nextColumnId };
    }
  }
}

function getActiveCellRange(ranges: CellSelectionState) {
  return ranges[ranges.length - 1] ?? null;
}

export const dataGridSelection = {
  getCellKey,
  getRowCellSelectionKey,
  getFocusedCellPosition,
  getSelectionEdgePosition,
  getHasCellRangeSelection,
  getRowDisplayIndex,
  getTabTargetCell,
};
