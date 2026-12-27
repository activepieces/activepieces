import { tryCatch } from '@activepieces/core-utils';
import { assignTableAPIs, type TableFeature } from '@tanstack/react-table';
import { t } from 'i18next';

import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';
import { dataGridClipboardText } from '@/components/custom/data-grid/lib/data-grid-clipboard-text';
import { dataGridColumnLayout } from '@/components/custom/data-grid/lib/data-grid-column-layout';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type { ClipboardContent } from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type {
  DataGridInstance,
  PasteCellsOptions,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';
import { pasteCells } from '@/components/custom/data-grid/lib/features/data-grid-paste';

const dataGridClipboardFeature: TableFeature = {
  constructTableAPIs: (table) => {
    const instance = dataGridFeatureUtils.asDataGrid(table);

    assignTableAPIs('dataGridClipboardFeature', table, {
      table_getSelectedCells: {
        fn: () => dataGridFeatureUtils.getSelectedCells(instance),
      },
      table_copySelectedCells: {
        fn: () => copySelectedCells(instance),
      },
      table_cutSelectedCells: {
        fn: () => cutSelectedCells(instance),
      },
      table_pasteCells: {
        fn: (options?: PasteCellsOptions) => pasteCells(instance, options),
      },
    });
  },
};

async function copySelectedCells(table: DataGridInstance) {
  const serialized = serializeSelectedCells(table);
  if (!serialized) return;
  const { error } = await tryCatch(() => writeClipboard(serialized));
  if (error) {
    notifyCopyFailed(table);
  }
}

async function cutSelectedCells(table: DataGridInstance) {
  if (table.options.readOnly) return;

  const serialized = serializeSelectedCells(table);
  if (!serialized) return;

  const cutCells = dataGridFeatureUtils
    .getSelectedCells(table)
    .filter((cell) => dataGridCellUpdates.getCanEditCell(table, cell.columnId));

  const { error } = await tryCatch(() => writeClipboard(serialized));
  if (error) {
    notifyCopyFailed(table);
    return;
  }

  if (cutCells.length > 0) {
    const store = dataGridCellUpdateStore.getCellUpdateStore(table);
    dataGridCellUpdateStore.endLastHistoryEntry(table);
    dataGridCellUpdates.runWithReason(table, 'edit', () => {
      dataGridCellUpdates.updateEditableCells(
        table,
        cutCells.map((cell) => ({
          ...cell,
          value: dataGridCellUpdates.getEmptyValueForColumn(
            table,
            cell.columnId,
          ),
        })),
      );
      dataGridCellUpdates.commitCellUpdates(table, store);
    });
    dataGridCellUpdateStore.endLastHistoryEntry(table);
  }
}

function notifyCopyFailed(table: DataGridInstance) {
  table.options.onClipboardNotice?.({
    variant: 'error',
    message: t('Failed to copy to clipboard'),
  });
}

function serializeSelectedCells(table: DataGridInstance) {
  const bounds = table.getCellSelectionBounds();
  const [bound] = bounds;
  if (bounds.length === 1 && bound) {
    return serializeCellRange(table, bound);
  }

  const cells = dataGridFeatureUtils.getSelectedCells(table);
  if (cells.length === 0) return null;

  const cellKeys = new Set(
    cells.map((c) => dataGridSelection.getCellKey(c.rowId, c.columnId)),
  );
  const rowIds = new Set(cells.map((cell) => cell.rowId));
  const columnIdSet = new Set(cells.map((cell) => cell.columnId));
  const rows = table.getRowModel().rows.filter((row) => rowIds.has(row.id));
  const columnIds = dataGridFeatureUtils
    .getSelectableColumnIds(table)
    .filter((id) => columnIdSet.has(id));

  const values = rows.map((row) => {
    const cellsByColumnId = row.getAllCellsByColumnId();
    return columnIds.map((columnId) => {
      if (!cellKeys.has(dataGridSelection.getCellKey(row.id, columnId)))
        return '';
      const cell = cellsByColumnId[columnId];
      return cell ? dataGridCellValues.getTextCellValue(cell.getValue()) : '';
    });
  });

  return dataGridClipboardText.toClipboardContent(values);
}

function serializeCellRange(
  table: DataGridInstance,
  bound: ReturnType<DataGridInstance['getCellSelectionBounds']>[number],
) {
  const columnIndexes = table.getCellSelectionColumnIndexes();
  const columns = dataGridColumnLayout
    .getColumnsInScreenOrder(table)
    .filter((column) => {
      const columnIndex = columnIndexes[column.id];
      return (
        dataGridColumnLayout.getIsSelectableColumn(column) &&
        columnIndex !== undefined &&
        columnIndex >= bound.minColumnIndex &&
        columnIndex <= bound.maxColumnIndex
      );
    });
  const rows = table
    .getRowModel()
    .rows.slice(bound.minRowIndex, bound.maxRowIndex + 1);
  if (columns.length === 0 || rows.length === 0) return null;

  const readValues = columns.map(dataGridColumnLayout.getColumnValueReader);
  const values = rows.map((row) =>
    columns.map((_, index) =>
      dataGridCellValues.getTextCellValue(readValues[index]?.(row)),
    ),
  );

  return dataGridClipboardText.toClipboardContent(values);
}

async function writeClipboard({ text, html }: ClipboardContent) {
  if (typeof ClipboardItem === 'undefined') {
    await navigator.clipboard.writeText(text);
    return;
  }
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' }),
    }),
  ]);
}

export { dataGridClipboardFeature };
