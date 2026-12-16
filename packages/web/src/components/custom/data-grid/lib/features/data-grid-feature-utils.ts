import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import type { CellPosition } from '@/components/custom/data-grid/lib/data-grid-types';
import type { DataGridInstance } from '@/components/custom/data-grid/lib/features/data-grid-feature-types';

function getSelectedCells(table: DataGridInstance) {
  const bounds = table.getCellSelectionBounds();
  if (bounds.length === 0) return [];

  const rows = table.getRowModel().rows;
  const columnIds: string[] = [];
  for (const [columnId, columnIndex] of Object.entries(
    table.getCellSelectionColumnIndexes(),
  )) {
    columnIds[columnIndex] = columnId;
  }
  const dataColumnIds = new Set(getSelectableColumnIds(table));

  const cells: CellPosition[] = [];
  for (const bound of bounds) {
    for (
      let rowIndex = bound.minRowIndex;
      rowIndex <= bound.maxRowIndex;
      rowIndex++
    ) {
      const rowId = rows[rowIndex]?.id;
      if (!rowId) continue;

      for (
        let columnIndex = bound.minColumnIndex;
        columnIndex <= bound.maxColumnIndex;
        columnIndex++
      ) {
        const columnId = columnIds[columnIndex];
        if (columnId && dataColumnIds.has(columnId)) {
          cells.push({ rowId, columnId });
        }
      }
    }
  }
  return cells;
}

function getSelectableColumnIds(table: DataGridInstance) {
  return dataGridColumnLayout
    .getColumnsInScreenOrder(table)
    .filter(dataGridColumnLayout.getIsSelectableColumn)
    .map((column) => column.id);
}

function asDataGrid(table: object) {
  return table as DataGridInstance;
}

export const dataGridFeatureUtils = {
  asDataGrid,
  getSelectableColumnIds,
  getSelectedCells,
};
