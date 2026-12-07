import {
  isNil,
  TABLE_V2_SORT_LIMITS,
  TableV2FieldResponse,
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
import { useMemo, useRef } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataChangeDetails } from '@/components/custom/data-grid/lib/data-grid-types';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2FieldHooks } from '../hooks/tables-v2-field-hooks';
import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tablesV2RecordHooks } from '../hooks/tables-v2-record-hooks';

import { GridRow, tableV2GridColumns } from './table-v2-grid-columns';

export function TableV2Grid({ tableExternalId, fields }: TableV2GridProps) {
  const view = tablesV2Hooks.useView({ fields });
  const sort = view.sorting.map(tableV2GridColumns.toSortKey);
  const recordPages = tablesV2RecordHooks.useRecordPages({
    tableExternalId,
    sort,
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
      key={JSON.stringify({ sort })}
      tableExternalId={tableExternalId}
      fields={fields}
      recordPages={recordPages}
      sorting={view.sorting}
      sort={sort}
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
  onSortingChange,
}: LoadedRecordsGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(containerRef);
  const saveCellChanges = tablesV2RecordHooks.useSaveCellChanges({
    tableExternalId,
    sort,
    fields,
  });
  const moveField = tablesV2FieldHooks.useMoveField({ tableExternalId });
  const rows = useMemo(
    () =>
      recordPages.data?.pages
        .flatMap((page) => page.data)
        .map(tableV2GridColumns.toGridRow) ?? [],
    [recordPages.data],
  );
  const { columns, columnWidths, onColumnSizingChange } =
    tableV2GridColumns.useColumnLayout({ tableExternalId, fields });

  const { table, ...dataGridProps } = useDataGrid({
    columns,
    data: rows,
    getRowId: (row) => tableV2GridColumns.recordIdOf(row),
    enableUndoRedo: true,
    enablePaste: true,
    hasMoreRows: recordPages.hasNextPage,
    manualSorting: true,
    maxMultiSortColCount: TABLE_V2_SORT_LIMITS.maxKeys,
    state: {
      sorting,
      columnSizing: columnWidths,
    },
    onColumnSizingChange,
    onSortingChange,
    onDataChange,
    onColumnOrderChange,
    onRowsEndReached,
  });

  function onDataChange(
    _rows: GridRow[],
    { changes }: DataChangeDetails<GridRow>,
  ) {
    if (changes.length > 0) {
      saveCellChanges.mutate(changes);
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
      moveField.mutate({
        field: movedField,
        position: nextFieldIds.indexOf(movedField.externalId),
      });
    }
  }

  function onRowsEndReached() {
    if (
      recordPages.hasNextPage &&
      !recordPages.isFetchingNextPage &&
      !recordPages.isFetchNextPageError
    ) {
      recordPages.fetchNextPage().catch(() => undefined);
    }
  }

  return (
    <div ref={containerRef} className="relative flex min-h-0 flex-1 flex-col">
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
        emptyState={null}
      />
    </div>
  );
}

const LOADING_ROW_COUNT = 3;

type TableV2GridProps = {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
};

type LoadedRecordsGridProps = TableV2GridProps & {
  sorting: SortingState;
  sort: TableV2SortKey[];
  onSortingChange: (sortingOrUpdater: Updater<SortingState>) => void;
  recordPages: ReturnType<typeof tablesV2RecordHooks.useRecordPages>;
};
