import { isNil, TABLE_V2_SORT_LIMITS } from '@activepieces/shared';
import {
  ColumnOrderState,
  functionalUpdate,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { useMemo, useRef } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataChangeDetails } from '@/components/custom/data-grid/lib/data-grid-types';
import { Button } from '@/components/ui/button';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2RecordHooks } from '../hooks/tables-v2-record-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tablesV2UndoHooks } from '../hooks/tables-v2-undo-hooks';
import { GridRow, tableV2GridRows } from '../lib/table-v2-grid-rows';
import { HistoryEntryKind } from '../lib/table-v2-history';

import { TableV2DeleteFieldDialog } from './table-v2-delete-field-dialog';
import { tableV2GridColumns } from './table-v2-grid-columns';
import { TableV2NoFieldsState } from './table-v2-no-fields-state';
import { TableV2DeleteOptionDialog } from './table-v2-option-menu';

export function TableV2Grid() {
  const { sort, filters } = tablesV2UiHooks.useViewSortAndFilters();
  const recordPages = tablesV2RecordHooks.useRecordPages();

  const { isError, data, refetch } = recordPages;

  if (isError && isNil(data)) {
    return (
      <DataFetchErrorState entity={t('records')} onRetry={() => refetch()} />
    );
  }
  return (
    <LoadedRecordsGrid
      key={JSON.stringify({ sort, filters })}
      recordPages={recordPages}
    />
  );
}

function LoadedRecordsGrid({ recordPages }: LoadedRecordsGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    data: loadedRecordPages,
    isPending: isLoadingRecords,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = recordPages;
  const { height } = useElementSize(containerRef);
  const canEditTable = tablesV2Hooks.useCanEditTable();
  const fields = tablesV2UiHooks.useLoadedFields();
  const { mutate: saveCellChanges } = tablesV2RecordHooks.useSaveCellChanges();
  const { mutate: moveField } = tablesV2FieldHooks.useMoveField();
  const rows = useMemo(
    () =>
      (loadedRecordPages?.pages.flatMap((page) => page.data) ?? []).map(
        tableV2GridRows.toGridRow,
      ),
    [loadedRecordPages],
  );
  const {
    fieldInsert,
    columns,
    sorting,
    columnVisibility,
    columnPinning,
    columnWidths,
    onColumnSizingChange,
    onColumnVisibilityChange,
    onColumnPinningChange,
  } = tableV2GridColumns.useColumnLayout({
    canEditTable,
    getIsColumnResizing: () =>
      table.atoms.columnResizing.get().isResizingColumn !== false,
  });
  const addHistoryEntry = tablesV2UiHooks.useTableViewStateContext(
    (state) => state.addHistoryEntry,
  );
  const { undo, redo } = tablesV2UndoHooks.useUndoRedo();

  const { table, ...dataGridProps } = useDataGrid({
    onUndo: undo,
    onRedo: redo,
    columns,
    data: rows,
    getRowId: (row) => tableV2GridRows.readRecordId(row),
    readOnly: !canEditTable,
    enableUndoRedo: true,
    enablePaste: true,
    hasMoreRows: hasNextPage,
    manualSorting: true,
    initialState: { rowHeight: 'auto' },
    maxMultiSortColCount: TABLE_V2_SORT_LIMITS.maxKeys,
    state: {
      sorting,
      columnSizing: columnWidths,
      columnVisibility,
      columnPinning,
    },
    onColumnSizingChange,
    onColumnVisibilityChange,
    onColumnPinningChange,
    onDataChange,
    onColumnOrderChange,
    onRowsEndReached,
    insertPastedRowsPastLoadedRows: () => undefined,
  });

  function onDataChange(
    _rows: GridRow[],
    { changes, historyEntry, mergesIntoLastEntry }: DataChangeDetails<GridRow>,
  ) {
    const fieldIds = new Set(fields.map((field) => field.externalId));
    const fieldChanges = changes.filter((change) =>
      fieldIds.has(change.columnId),
    );
    if (fieldChanges.length > 0) {
      saveCellChanges(fieldChanges);
    }
    if (!isNil(historyEntry)) {
      addHistoryEntry({
        entry: { kind: HistoryEntryKind.RECORDS, gridEntry: historyEntry },
        mergesIntoLastEntry,
      });
    }
  }

  function onColumnOrderChange(orderOrUpdater: Updater<ColumnOrderState>) {
    const fieldIds = fields.map((field) => field.externalId);
    const nextOrder = functionalUpdate(orderOrUpdater, fieldIds);
    const nextFieldIds = nextOrder.filter((id) => fieldIds.includes(id));
    const movedFieldId = tableV2GridColumns.findMovedFieldId({
      before: fieldIds,
      after: nextFieldIds,
    });
    const movedField = fields.find(
      (field) => field.externalId === movedFieldId,
    );
    if (movedField) {
      moveField({
        field: movedField,
        position: nextFieldIds.indexOf(movedField.externalId),
      });
    }
  }

  function onRowsEndReached() {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      fetchNextPage().catch(() => undefined);
    }
  }

  return (
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col">
      <DataGrid
        {...dataGridProps}
        table={table}
        height={height}
        loadingRowCount={
          isLoadingRecords
            ? Math.ceil(height / table.getRowSize())
            : hasNextPage
            ? LOADING_ROW_COUNT
            : 0
        }
        loadMoreError={
          isFetchNextPageError ? (
            <div
              className="flex items-center gap-3 text-sm text-gray-11"
              data-testid="table-v2-load-more-error"
            >
              {t('Trouble loading more records')}
              <Button
                variant="outline"
                size="sm"
                loading={isFetchingNextPage}
                onClick={() => fetchNextPage().catch(() => undefined)}
              >
                <RefreshCw className="size-4" />
                {t('Try again')}
              </Button>
            </div>
          ) : null
        }
        emptyState={null}
      />
      {fields.length === 0 && isNil(fieldInsert) && <TableV2NoFieldsState />}
      <TableV2DeleteFieldDialog />
      <TableV2DeleteOptionDialog />
    </div>
  );
}

const LOADING_ROW_COUNT = 3;

type LoadedRecordsGridProps = {
  recordPages: ReturnType<typeof tablesV2RecordHooks.useRecordPages>;
};
