import { isNil, TABLE_V2_SORT_LIMITS } from '@activepieces/shared';
import {
  ColumnOrderState,
  functionalUpdate,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { ReactNode, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { DataGridPlaceholderRows } from '@/components/custom/data-grid/data-grid-row';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import {
  CreateRowDetails,
  CreateRowsDetails,
  DataChangeDetails,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { Button } from '@/components/ui/button';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2RecordHooks } from '../hooks/tables-v2-record-hooks';
import { tablesV2UiHooks } from '../hooks/tables-v2-ui-hooks';
import { tablesV2UndoHooks } from '../hooks/tables-v2-undo-hooks';
import { GridRow, tableV2GridRows } from '../lib/table-v2-grid-rows';
import { HistoryEntryKind } from '../lib/table-v2-history';
import { tableV2NewRecordFields } from '../lib/table-v2-new-record-fields';

import { TableV2DeleteFieldDialog } from './table-v2-delete-field-dialog';
import { tableV2GridColumns } from './table-v2-grid-columns';
import {
  TableV2NoFieldsState,
  TableV2NoMatchingRecordsState,
} from './table-v2-no-fields-state';
import { TableV2DeleteOptionDialog } from './table-v2-option-menu';
import { TableV2RecordBulkActions } from './table-v2-record-bulk-actions';
import { RecordSheetType, TableV2RecordSheet } from './table-v2-record-sheet';

export function TableV2Grid({ footerEnd }: TableV2GridProps) {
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
      footerEnd={footerEnd}
    />
  );
}

function LoadedRecordsGrid({ recordPages, footerEnd }: LoadedRecordsGridProps) {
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
  const { filters } = tablesV2UiHooks.useViewSortAndFilters();
  const { mutate: saveCellChanges } = tablesV2RecordHooks.useSaveCellChanges();
  const { mutate: moveField } = tablesV2FieldHooks.useMoveField();
  const { mutate: insertRecords, isPending: isInsertingRecords } =
    tablesV2RecordHooks.useInsertRecords();
  const insertRecordsShownAtOnceInGrid =
    tablesV2RecordHooks.useInsertRecordsShownAtOnceInGrid();
  const restoreRecords = tablesV2RecordHooks.useRestoreRecords();
  const { mutate: deleteRecords } = tablesV2RecordHooks.useDeleteRecords();
  const rows = useMemo(
    () =>
      (loadedRecordPages?.pages.flatMap((page) => page.data) ?? []).map(
        tableV2GridRows.toGridRow,
      ),
    [loadedRecordPages],
  );
  const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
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
    onExpandRecord: setExpandedRecordId,
    getIsColumnResizing: () =>
      table.atoms.columnResizing.get().isResizingColumn !== false,
  });
  const [changeViewSettings, addHistoryEntry] =
    tablesV2UiHooks.useTableViewStateContext((state) => [
      state.changeViewSettings,
      state.addHistoryEntry,
    ]);
  const { undo, redo } = tablesV2UndoHooks.useUndoRedo();
  const [newRecordValues, setNewRecordValues] = useState<Record<
    string,
    unknown
  > | null>(null);
  const viewRecordCount = tablesV2RecordHooks.useViewRecordCount();
  const expandedRowIndex = rows.findIndex(
    (row) => tableV2GridRows.readRecordId(row) === expandedRecordId,
  );
  const expandedRow = rows[expandedRowIndex];
  const previousRow = rows[expandedRowIndex - 1];
  const hasNextRecord = expandedRowIndex + 1 < rows.length || hasNextPage;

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
    enableRowDeletion: true,
    enableRowSelection: canEditTable,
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
    createRowForAddAction:
      fields.length > 0 && !isLoadingRecords ? createRecordRow : undefined,
    createRowsForPaste:
      fields.length > 0 && !isLoadingRecords
        ? createRecordRowsAtEnd
        : undefined,
    insertPastedRowsPastLoadedRows: insertPastedRecordsAtTableEnd,
  });

  async function createRecordRow(
    trigger: CreateRowDetails,
  ): Promise<GridRow | null> {
    if (!isNewRecordShownWhereServerPutsIt(trigger)) {
      return openNewRecordSheet();
    }
    const [row] = await createRecordRowsAtEnd({ count: 1 });
    return row ?? null;
  }

  function isNewRecordShownWhereServerPutsIt(trigger: CreateRowDetails) {
    const shownRows = table.getRowModel().rows;
    if (shownRows.length === 0) {
      return true;
    }
    if (
      trigger.reason === 'insert-below' &&
      trigger.afterRowId !== shownRows.at(-1)?.id
    ) {
      return false;
    }
    const container = dataGridProps.dataGridRef.current;
    if (hasNextPage || isNil(container)) {
      return false;
    }
    const distanceToBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    return distanceToBottom <= SCROLLED_TO_BOTTOM_TOLERANCE_PX;
  }

  function openNewRecordSheet(): null {
    const { fields: filledFields } = tableV2NewRecordFields.toNewRecordFields({
      filters,
      fields,
    });
    setNewRecordValues(filledFields);
    return null;
  }

  function createRecordRowsAtEnd({
    count,
  }: Pick<CreateRowsDetails, 'count'>): Promise<GridRow[]> {
    const { fields: filledFields, matchesFilters } =
      tableV2NewRecordFields.toNewRecordFields({ filters, fields });
    const records = insertRecordsShownAtOnceInGrid({ count, filledFields });
    if (!matchesFilters) {
      toast(
        t(
          '{count, plural, =1 {Record added. It does not match the filters, so it hides when the view reloads.} other {Records added. They do not match the filters, so they hide when the view reloads.}}',
          { count: records.length },
        ),
      );
    }
    return Promise.resolve(records.map(tableV2GridRows.toGridRow));
  }

  function insertPastedRecordsAtTableEnd(rowValues: Record<string, unknown>[]) {
    const { fields: filledFields } = tableV2NewRecordFields.toNewRecordFields({
      filters,
      fields,
    });
    insertRecords(
      rowValues.map((values) => ({ fields: { ...filledFields, ...values } })),
    );
    toast(
      t(
        '{count, plural, =1 {1 record was added to the end of the table.} other {# records were added to the end of the table.}}',
        { count: rowValues.length },
      ),
    );
  }

  function onDataChange(
    _rows: GridRow[],
    {
      reason,
      changes,
      addedRows,
      removedRows,
      historyEntry,
      mergesIntoLastEntry,
    }: DataChangeDetails<GridRow>,
  ) {
    if (removedRows.length > 0) {
      deleteRecords(
        removedRows.map((row) => tableV2GridRows.readRecordId(row)),
      );
    }
    if ((reason === 'undo' || reason === 'redo') && addedRows.length > 0) {
      restoreRecords(
        addedRows.map((row) => ({
          id: tableV2GridRows.readRecordId(row),
          fields: tableV2GridRows.toRecordFields(row),
        })),
      );
    }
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

  async function expandNextRecord() {
    const nextRow = rows[expandedRowIndex + 1];
    if (!isNil(nextRow)) {
      setExpandedRecordId(tableV2GridRows.readRecordId(nextRow));
      return;
    }
    const { data } = await fetchNextPage();
    const nextRecord = data?.pages.flatMap((page) => page.data)[
      expandedRowIndex + 1
    ];
    if (!isNil(nextRecord)) {
      setExpandedRecordId(nextRecord.id);
    }
  }

  function updateExpandedRecord({
    recordId,
    recordFields,
  }: {
    recordId: string;
    recordFields: Record<string, string>;
  }) {
    table.updateCells(
      fields.flatMap((field) =>
        field.externalId in recordFields
          ? [
              {
                rowId: recordId,
                columnId: field.externalId,
                value: tableV2GridRows.parseCellValueForGrid({
                  field,
                  value: recordFields[field.externalId],
                }),
              },
            ]
          : [],
      ),
    );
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
        footerEnd={footerEnd}
        highlightedRowId={isNil(expandedRow) ? null : expandedRecordId}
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
        emptyState={
          fields.length === 0 || isLoadingRecords ? null : isNil(filters) ? (
            canEditTable && (
              <DataGridPlaceholderRows
                table={table}
                count={PLACEHOLDER_ROW_COUNT}
                onRowAdd={() => dataGridProps.onRowAdd?.()}
              />
            )
          ) : (
            <TableV2NoMatchingRecordsState
              onClearFilters={() =>
                changeViewSettings({
                  filters: { simple: [], advanced: null },
                })
              }
            />
          )
        }
      />
      {fields.length === 0 && isNil(fieldInsert) && <TableV2NoFieldsState />}
      {canEditTable && <TableV2RecordBulkActions table={table} />}
      <TableV2DeleteFieldDialog />
      <TableV2DeleteOptionDialog />
      <TableV2RecordSheet
        open={!isNil(newRecordValues) || !isNil(expandedRow)}
        onOpenChange={(open) => {
          if (!open) {
            setNewRecordValues(null);
            setExpandedRecordId(null);
          }
        }}
        record={
          isNil(expandedRow)
            ? {
                type: RecordSheetType.NEW,
                initialValues: newRecordValues ?? {},
                isCreating: isInsertingRecords,
                onCreate: ({ recordFields, onCreated }) =>
                  insertRecords([{ fields: recordFields }], {
                    onSuccess: onCreated,
                  }),
              }
            : {
                type: RecordSheetType.EXISTING,
                recordId: tableV2GridRows.readRecordId(expandedRow),
                values: tableV2GridRows.toRecordFields(expandedRow),
                recordNumber: expandedRowIndex + 1,
                totalCount: viewRecordCount,
                onPrevious: isNil(previousRow)
                  ? null
                  : () =>
                      setExpandedRecordId(
                        tableV2GridRows.readRecordId(previousRow),
                      ),
                onNext: hasNextRecord
                  ? () => {
                      expandNextRecord().catch(() => undefined);
                    }
                  : null,
                onUpdate: updateExpandedRecord,
              }
        }
      />
    </div>
  );
}

const LOADING_ROW_COUNT = 3;
const PLACEHOLDER_ROW_COUNT = 3;
const SCROLLED_TO_BOTTOM_TOLERANCE_PX = 8;

type TableV2GridProps = {
  footerEnd: ReactNode;
};

type LoadedRecordsGridProps = TableV2GridProps & {
  recordPages: ReturnType<typeof tablesV2RecordHooks.useRecordPages>;
};
