import { tryCatch } from '@activepieces/core-utils';
import {
  isNil,
  TABLE_V2_SORT_LIMITS,
  TableV2FieldResponse,
  TableV2FilterGroup,
  TableV2Record,
  TableV2SortKey,
} from '@activepieces/shared';
import {
  ColumnOrderState,
  functionalUpdate,
  SortingState,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { DataGridPlaceholderRows } from '@/components/custom/data-grid/data-grid-row';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import {
  CreateRowsDetails,
  DataChangeDetails,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2RecordHooks } from '../hooks/tables-v2-record-hooks';
import { tableV2Filters } from '../lib/table-v2-filters';
import { tableV2NewRecordFields } from '../lib/table-v2-new-record-fields';

import { TableV2DeleteFieldDialog } from './table-v2-delete-field-dialog';
import { GridRow, tableV2GridColumns } from './table-v2-grid-columns';
import { TableV2NewRecordSheet } from './table-v2-new-record-sheet';
import {
  TableV2NoFieldsState,
  TableV2NoMatchingRecordsState,
} from './table-v2-no-fields-state';
import { TableV2DeleteOptionDialog } from './table-v2-option-menu';
import { TableV2GridTableContext } from './table-v2-option-picker';
import { TableV2RecordBulkActions } from './table-v2-record-bulk-actions';

export function TableV2Grid({ tableExternalId, fields }: TableV2GridProps) {
  const view = tablesV2Hooks.useView({ tableExternalId, fields });
  const sort = view.sorting.map(tableV2GridColumns.toSortKey);
  const viewFilters = { simple: view.filters, advanced: view.advancedFilter };
  const filters = tableV2Filters.toRequestFilters({
    filters: viewFilters,
    fields,
  });
  const recordPages = tablesV2RecordHooks.useRecordPages({
    tableExternalId,
    sort,
    filters,
  });

  if (recordPages.isError && isNil(recordPages.data)) {
    return (
      <DataFetchErrorState
        entity={t('records')}
        onRetry={() => recordPages.refetch()}
      />
    );
  }
  if (recordPages.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }
  return (
    <LoadedRecordsGrid
      key={JSON.stringify({ sort, filters })}
      tableExternalId={tableExternalId}
      fields={fields}
      recordPages={recordPages}
      sorting={view.sorting}
      sort={sort}
      filters={filters}
      onClearFilters={() => view.setViewFilters({ simple: [], advanced: null })}
      onSortingChange={view.setSorting}
    />
  );
}

function LoadedRecordsGrid({
  tableExternalId,
  fields,
  recordPages,
  sorting,
  sort,
  filters,
  onClearFilters,
  onSortingChange,
}: LoadedRecordsGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(containerRef);
  const canEditTable = tablesV2Hooks.useCanEditTable();
  const saveCellChanges = tablesV2RecordHooks.useSaveCellChanges({
    tableExternalId,
    sort,
    filters,
    fields,
  });
  const moveField = tablesV2FieldHooks.useMoveField({ tableExternalId });
  const insertRecords = tablesV2RecordHooks.useInsertRecords({
    tableExternalId,
  });
  const deleteRecords = tablesV2RecordHooks.useDeleteRecords({
    tableExternalId,
  });
  const duplicateRecordsMutation = tablesV2RecordHooks.useDuplicateRecords({
    tableExternalId,
  });
  const keepAddedRecords = tablesV2RecordHooks.useKeepAddedRecords({
    tableExternalId,
  });
  const createdRecordsRef = useRef(new Map<string, TableV2Record>());
  const addedRecordPages = tablesV2RecordHooks.useAddedRecords({
    tableExternalId,
  });
  const { rows, addedOnlyRecordIds } = useMemo(() => {
    const serverRecords =
      recordPages.data?.pages.flatMap((page) => page.data) ?? [];
    const serverRecordIds = new Set(serverRecords.map((record) => record.id));
    const addedOnlyRecords = addedRecordPages.pages
      .flatMap((page) => page.data)
      .filter((record) => !serverRecordIds.has(record.id));
    return {
      rows: [...serverRecords, ...addedOnlyRecords].map(
        tableV2GridColumns.toGridRow,
      ),
      addedOnlyRecordIds: new Set(addedOnlyRecords.map((record) => record.id)),
    };
  }, [recordPages.data, addedRecordPages]);
  const {
    fieldInsert,
    columns,
    columnVisibility,
    columnPinning,
    columnWidths,
    onColumnSizingChange,
    onColumnVisibilityChange,
    onColumnPinningChange,
  } = tableV2GridColumns.useColumnLayout({
    tableExternalId,
    fields,
    canEditTable,
  });
  const [newRecordValues, setNewRecordValues] = useState<Record<
    string,
    unknown
  > | null>(null);

  const { table, ...dataGridProps } = useDataGrid({
    columns,
    data: rows,
    getRowId: (row) => tableV2GridColumns.recordIdOf(row),
    readOnly: !canEditTable,
    enableUndoRedo: true,
    enablePaste: true,
    hasMoreRows: recordPages.hasNextPage,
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
    onSortingChange,
    onDataChange,
    onColumnOrderChange,
    onRowsEndReached,
    createRow: fields.length > 0 ? createRecordRow : undefined,
    createRows: fields.length > 0 ? createPastedRecords : undefined,
  });

  async function createRecordRow(): Promise<GridRow | null> {
    if (table.getRowModel().rows.length > 0) {
      return openNewRecordSheet();
    }
    const [row] = await createPastedRecords({ count: 1 });
    return row ?? null;
  }

  function openNewRecordSheet(): null {
    const { fields: filledFields } = tableV2NewRecordFields.toNewRecordFields({
      filters,
      fields,
    });
    setNewRecordValues(filledFields);
    return null;
  }

  async function createPastedRecords({
    count,
  }: Pick<CreateRowsDetails, 'count'>): Promise<GridRow[]> {
    const { fields: filledFields, matchesFilters } =
      tableV2NewRecordFields.toNewRecordFields({ filters, fields });
    const { data: records } = await tryCatch(() =>
      insertRecords.mutateAsync(
        Array.from({ length: count }, () => filledFields),
      ),
    );
    if (isNil(records)) {
      return [];
    }
    for (const record of records) {
      createdRecordsRef.current.set(record.id, record);
    }
    if (!matchesFilters) {
      toast(
        t(
          '{count, plural, =1 {Record added. It does not match the filters, so it hides when the view reloads.} other {Records added. They do not match the filters, so they hide when the view reloads.}}',
          { count: records.length },
        ),
      );
    }
    return records.map(tableV2GridColumns.toGridRow);
  }

  function onDataChange(
    _rows: GridRow[],
    { reason, changes, addedRows, removedRows }: DataChangeDetails<GridRow>,
  ) {
    if (removedRows.length > 0) {
      deleteRecords.mutate(
        removedRows.map((row) => tableV2GridColumns.recordIdOf(row)),
      );
    }
    if (reason === 'undo' || reason === 'redo') {
      if (addedRows.length > 0) {
        restoreRecords(addedRows).catch(() => undefined);
      }
    } else {
      const addedRecords = addedRows.flatMap((row) => {
        const record = createdRecordsRef.current.get(
          tableV2GridColumns.recordIdOf(row),
        );
        return isNil(record) ? [] : [record];
      });
      if (addedRecords.length > 0) {
        keepAddedRecords(addedRecords);
      }
    }
    const fieldIds = new Set(fields.map((field) => field.externalId));
    const fieldChanges = changes.filter((change) =>
      fieldIds.has(change.columnId),
    );
    if (fieldChanges.length > 0) {
      saveCellChanges.mutate(fieldChanges);
    }
  }

  function clearRecords(recordIds: string[]) {
    table.clearCells(
      recordIds.flatMap((rowId) =>
        fields.map((field) => ({ rowId, columnId: field.externalId })),
      ),
    );
  }

  function duplicateRecords(recordIds: string[]) {
    const recordFields = rows
      .filter((row) => recordIds.includes(tableV2GridColumns.recordIdOf(row)))
      .map(tableV2GridColumns.toRecordFields);
    duplicateRecordsMutation.mutate(recordFields);
  }

  async function restoreRecords(restoredRows: GridRow[]) {
    const { data: records } = await tryCatch(() =>
      insertRecords.mutateAsync(
        restoredRows.map(tableV2GridColumns.toRecordFields),
      ),
    );
    if (isNil(records)) {
      return;
    }
    table.replaceRows(
      new Map(
        records.flatMap((record, index): [string, GridRow][] => {
          const restoredRow = restoredRows[index];
          return isNil(restoredRow)
            ? []
            : [
                [
                  tableV2GridColumns.recordIdOf(restoredRow),
                  tableV2GridColumns.toGridRow(record),
                ],
              ];
        }),
      ),
    );
    keepAddedRecords(records);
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
      moveField.mutate({
        field: movedField,
        position: nextFieldIds.indexOf(movedField.externalId),
      });
    }
  }

  function onRowsEndReached() {
    const focusedRecordId = table.getFocusedCell()?.row.id;
    const isInAddedRecord =
      !isNil(focusedRecordId) && addedOnlyRecordIds.has(focusedRecordId);
    if (
      !isInAddedRecord &&
      recordPages.hasNextPage &&
      !recordPages.isFetchingNextPage &&
      !recordPages.isFetchNextPageError
    ) {
      recordPages.fetchNextPage().catch(() => undefined);
    }
  }

  return (
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col">
      <TableV2GridTableContext.Provider value={tableExternalId}>
        <DataGrid
          {...dataGridProps}
          table={table}
          height={height}
          loadingRowCount={recordPages.hasNextPage ? LOADING_ROW_COUNT : 0}
          loadMoreError={
            recordPages.isFetchNextPageError ? (
              <div
                className="flex items-center gap-3 text-sm text-gray-11"
                data-testid="table-v2-load-more-error"
              >
                {t('Trouble loading more records')}
                <Button
                  variant="outline"
                  size="sm"
                  loading={recordPages.isFetchingNextPage}
                  onClick={() =>
                    recordPages.fetchNextPage().catch(() => undefined)
                  }
                >
                  <RefreshCw className="size-4" />
                  {t('Try again')}
                </Button>
              </div>
            ) : null
          }
          emptyState={
            fields.length === 0 ? null : isNil(filters) ? (
              canEditTable && (
                <DataGridPlaceholderRows
                  table={table}
                  count={PLACEHOLDER_ROW_COUNT}
                  onRowAdd={() => dataGridProps.onRowAdd?.()}
                />
              )
            ) : (
              <TableV2NoMatchingRecordsState onClearFilters={onClearFilters} />
            )
          }
        />
      </TableV2GridTableContext.Provider>
      {fields.length === 0 && isNil(fieldInsert) && (
        <TableV2NoFieldsState tableExternalId={tableExternalId} />
      )}
      {canEditTable && (
        <TableV2RecordBulkActions
          table={table}
          isDuplicating={duplicateRecordsMutation.isPending}
          onDuplicate={duplicateRecords}
          onClear={clearRecords}
        />
      )}
      <TableV2DeleteFieldDialog tableExternalId={tableExternalId} />
      <TableV2DeleteOptionDialog tableExternalId={tableExternalId} />
      <TableV2NewRecordSheet
        tableExternalId={tableExternalId}
        fields={fields}
        initialValues={newRecordValues ?? {}}
        open={!isNil(newRecordValues)}
        onOpenChange={(open) => {
          if (!open) {
            setNewRecordValues(null);
          }
        }}
      />
    </div>
  );
}

const LOADING_ROW_COUNT = 3;
const PLACEHOLDER_ROW_COUNT = 3;

type TableV2GridProps = {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
};

type LoadedRecordsGridProps = TableV2GridProps & {
  sorting: SortingState;
  sort: TableV2SortKey[];
  filters: TableV2FilterGroup | undefined;
  onClearFilters: () => void;
  onSortingChange: (sortingOrUpdater: Updater<SortingState>) => void;
  recordPages: ReturnType<typeof tablesV2RecordHooks.useRecordPages>;
};
