import { tryCatch } from '@activepieces/core-utils';
import { t } from 'i18next';

import { dataGridClipboardText } from '@/components/custom/data-grid/lib/data-grid-clipboard-text';
import { dataGridSelection } from '@/components/custom/data-grid/lib/data-grid-selection';
import type {
  CellPosition,
  CellUpdate,
  ClipboardContent,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { dataGridCellUpdateStore } from '@/components/custom/data-grid/lib/features/data-grid-cell-update-store';
import { dataGridCellUpdates } from '@/components/custom/data-grid/lib/features/data-grid-cell-updates';
import type {
  DataGridInstance,
  PasteCellsOptions,
} from '@/components/custom/data-grid/lib/features/data-grid-feature-types';
import { dataGridFeatureUtils } from '@/components/custom/data-grid/lib/features/data-grid-feature-utils';

const ROWS_ADD_POLL_INTERVAL_MS = 100;
const MAX_PASTE_NEW_ROWS = 1000;
const ROWS_ADD_POLL_ATTEMPTS = 50;

async function pasteCells(
  table: DataGridInstance,
  { clipboard }: PasteCellsOptions = {},
) {
  const notify = table.options.onClipboardNotice;
  if (table.options.readOnly) return;

  const focusedCell = table.getFocusedCell();
  if (!focusedCell) return;

  const dataColumnIds = dataGridFeatureUtils.getSelectableColumnIds(table);
  const content = clipboard ?? (await tryCatch(readClipboard)).data;
  if (!content) {
    notify?.({
      variant: 'error',
      message: t(
        'Your browser blocked Paste from the menu. Press Ctrl+V (⌘+V on Mac) to paste.',
      ),
    });
    return;
  }

  try {
    const clipboardRows = dataGridClipboardText.parseClipboardRows({
      ...content,
      fallbackColumnCount: dataColumnIds.length,
    });
    if (clipboardRows.length === 0) return;

    const target = getPasteTarget(
      table,
      { rowId: focusedCell.row.id, columnId: focusedCell.column.id },
      clipboardRows,
      dataColumnIds,
    );
    if (target.rowIndex === -1 || target.columnIndex === -1) return;

    const store = dataGridCellUpdateStore.getCellUpdateStore(table);
    const rowCount = table.getRowModel().rows.length;
    const rowsNeeded = target.rowIndex + target.values.length - rowCount;
    const { hasMoreRows, insertPastedRowsPastLoadedRows } = table.options;
    const rowsToAdd = hasMoreRows
      ? 0
      : Math.min(Math.max(0, rowsNeeded), MAX_PASTE_NEW_ROWS);
    const addedRowCount =
      rowsToAdd > 0 ? await addPasteRows(table, rowsToAdd) : 0;
    const addedRowsEntry = addedRowCount > 0 ? store.lastEntry : null;
    if (addedRowCount > 0) {
      await waitForRowCount(table, rowCount + addedRowCount);
    }

    const rows = table.getRowModel().rows;
    const updates: CellUpdate[] = [];
    let skippedCount = 0;
    let endRowIndex = target.rowIndex;
    let endColumnIndex = target.columnIndex;

    for (const [pasteRowIndex, pasteRow] of target.values.entries()) {
      const rowIndex = target.rowIndex + pasteRowIndex;
      const rowId = rows[rowIndex]?.id;
      if (!rowId) break;

      for (const [pasteColumnIndex, text] of pasteRow.entries()) {
        const columnIndex = target.columnIndex + pasteColumnIndex;
        const columnId = dataColumnIds[columnIndex];
        if (!columnId) break;

        endRowIndex = Math.max(endRowIndex, rowIndex);
        endColumnIndex = Math.max(endColumnIndex, columnIndex);

        const column = table.getAllFlatColumnsById()[columnId];
        const parsed = column?.getCanEdit()
          ? dataGridClipboardText.parsePastedCellValue(
              text,
              column.columnDef.meta,
            )
          : null;
        if (!parsed) {
          skippedCount++;
          continue;
        }

        updates.push({ rowId, columnId, value: parsed.value });
      }
    }

    if (updates.length > 0) {
      dataGridCellUpdates.runWithReason(table, 'paste', () => {
        store.entryToMergeInto = addedRowsEntry;
        try {
          dataGridCellUpdates.updateEditableCells(table, updates);
          dataGridCellUpdates.commitCellUpdates(table, store);
        } finally {
          store.entryToMergeInto = null;
        }
      });
    }

    const pastedRowsPastLoadedRows =
      hasMoreRows && rowsNeeded > 0
        ? target.values.slice(-rowsNeeded).slice(0, MAX_PASTE_NEW_ROWS)
        : [];
    if (pastedRowsPastLoadedRows.length > 0) {
      insertPastedRowsPastLoadedRows(
        pastedRowsPastLoadedRows.map((pasteRow) =>
          parsePastedRowValues({
            table,
            pasteRow,
            columnIndex: target.columnIndex,
            dataColumnIds,
          }),
        ),
      );
    }

    const startRowId = rows[target.rowIndex]?.id;
    const startColumnId = dataColumnIds[target.columnIndex];
    const endRowId = rows[endRowIndex]?.id;
    const endColumnId = dataColumnIds[endColumnIndex];
    if (startRowId && startColumnId && endRowId && endColumnId) {
      table.selectCellRange({
        anchorRowId: startRowId,
        anchorColumnId: startColumnId,
        focusRowId: endRowId,
        focusColumnId: endColumnId,
      });
    }

    notify?.({
      variant: 'success',
      message: '',
      paste: {
        cellCount: updates.length,
        addedRowCount,
        skippedCount,
      },
    });
  } catch {
    notify?.({
      variant: 'error',
      message: t('Failed to paste. Please try again.'),
    });
  }
}

function parsePastedRowValues({
  table,
  pasteRow,
  columnIndex,
  dataColumnIds,
}: {
  table: DataGridInstance;
  pasteRow: string[];
  columnIndex: number;
  dataColumnIds: string[];
}): Record<string, unknown> {
  return Object.fromEntries(
    pasteRow.flatMap((text, pasteColumnIndex) => {
      const columnId = dataColumnIds[columnIndex + pasteColumnIndex];
      const column = columnId
        ? table.getAllFlatColumnsById()[columnId]
        : undefined;
      const parsed = column?.getCanEdit()
        ? dataGridClipboardText.parsePastedCellValue(
            text,
            column.columnDef.meta,
          )
        : null;
      return columnId && parsed ? [[columnId, parsed.value]] : [];
    }),
  );
}

async function addPasteRows(table: DataGridInstance, count: number) {
  const { createRowsForPaste } = table.options;
  if (!createRowsForPaste) return 0;
  const newRows = await createRowsForPaste({ reason: 'paste', count });
  if (newRows.length === 0) return 0;
  dataGridCellUpdates.runWithReason(table, 'paste', () =>
    table.addRows(newRows),
  );
  return newRows.length;
}

function getPasteTarget(
  table: DataGridInstance,
  focusedCell: CellPosition,
  clipboardRows: string[][],
  dataColumnIds: string[],
) {
  const rows = table.getRowModel().rows;
  const target = {
    rowIndex: dataGridSelection.getRowDisplayIndex(table, focusedCell.rowId),
    columnIndex: dataColumnIds.indexOf(focusedCell.columnId),
    values: clipboardRows,
  };

  const selectedCells = dataGridFeatureUtils.getSelectedCells(table);
  if (selectedCells.length < 2) return target;

  const rowIndexById = new Map(rows.map((row, index) => [row.id, index]));
  let minRow = Infinity;
  let maxRow = -Infinity;
  let minColumn = Infinity;
  let maxColumn = -Infinity;
  for (const { rowId, columnId } of selectedCells) {
    const rowIndex = rowIndexById.get(rowId) ?? -1;
    const columnIndex = dataColumnIds.indexOf(columnId);
    if (rowIndex === -1 || columnIndex === -1) continue;
    minRow = Math.min(minRow, rowIndex);
    maxRow = Math.max(maxRow, rowIndex);
    minColumn = Math.min(minColumn, columnIndex);
    maxColumn = Math.max(maxColumn, columnIndex);
  }
  if (minRow === Infinity) return target;

  const selectedRowCount = maxRow - minRow + 1;
  const selectedColumnCount = maxColumn - minColumn + 1;
  const blockRowCount = clipboardRows.length;
  const blockColumnCount = Math.max(...clipboardRows.map((row) => row.length));
  const isWholeMultiple =
    selectedRowCount % blockRowCount === 0 &&
    selectedColumnCount % blockColumnCount === 0 &&
    selectedRowCount * selectedColumnCount > blockRowCount * blockColumnCount;
  if (!isWholeMultiple) return target;

  return {
    rowIndex: minRow,
    columnIndex: minColumn,
    values: Array.from({ length: selectedRowCount }, (_, rowOffset) =>
      Array.from(
        { length: selectedColumnCount },
        (_, columnOffset) =>
          clipboardRows[rowOffset % blockRowCount]?.[
            columnOffset % blockColumnCount
          ] ?? '',
      ),
    ),
  };
}

async function readClipboard(): Promise<ClipboardContent> {
  try {
    const [item] = await navigator.clipboard.read();
    if (item) {
      return {
        text: await readClipboardType({ item, type: 'text/plain' }),
        html: await readClipboardType({ item, type: 'text/html' }),
      };
    }
  } catch {
    return { text: await navigator.clipboard.readText(), html: '' };
  }
  return { text: '', html: '' };
}

async function readClipboardType({
  item,
  type,
}: {
  item: ClipboardItem;
  type: string;
}) {
  if (!item.types.includes(type)) return '';
  const blob = await item.getType(type);
  return blob.text();
}

async function waitForRowCount(table: DataGridInstance, rowCount: number) {
  for (
    let attempt = 0;
    attempt < ROWS_ADD_POLL_ATTEMPTS &&
    table.getRowModel().rows.length < rowCount;
    attempt++
  ) {
    await new Promise((resolve) =>
      setTimeout(resolve, ROWS_ADD_POLL_INTERVAL_MS),
    );
  }
}

export { pasteCells };
