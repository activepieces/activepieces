import { isNil } from '@activepieces/core-utils';
import {
  FieldType,
  TableV2FieldResponse,
  TableV2Record,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { useMemo, useRef } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';

export function TableV2Grid({ tableExternalId, fields }: TableV2GridProps) {
  const recordPages = tablesV2Hooks.useRecordPages({ tableExternalId });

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
  return <LoadedRecordsGrid fields={fields} recordPages={recordPages} />;
}

function LoadedRecordsGrid({ fields, recordPages }: LoadedRecordsGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(containerRef);

  const rows = useMemo(
    () => recordPages.data?.pages.flatMap((page) => page.data) ?? [],
    [recordPages.data],
  );
  const columns = useMemo(() => fields.map(toColumn), [fields]);

  const { table, ...dataGridProps } = useDataGrid({
    columns,
    data: rows,
    getRowId: (row) => row.id,
    readOnly: true,
    hasMoreRows: recordPages.hasNextPage,
    onRowsEndReached,
    insertPastedRowsPastLoadedRows: () => undefined,
  });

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

function toColumn(
  field: TableV2FieldResponse,
): ColumnDef<DataGridFeatures, TableV2Record> {
  return {
    id: field.externalId,
    accessorFn: (record) => record.fields[field.externalId],
    header: field.name,
    meta: toColumnMeta(field),
    minSize: 160,
  };
}

function toColumnMeta(field: TableV2FieldResponse): DataGridColumnMeta {
  switch (field.type) {
    case FieldType.NUMBER:
      return { label: field.name, variant: 'number' };
    case FieldType.DATE:
      return { label: field.name, variant: 'date' };
    case FieldType.DATETIME:
      return { label: field.name, variant: 'datetime' };
    case FieldType.TEXT:
    case FieldType.STATIC_DROPDOWN:
      return { label: field.name, variant: 'long-text' };
  }
}

const LOADING_ROW_COUNT = 3;

type TableV2GridProps = {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
};

type LoadedRecordsGridProps = {
  fields: TableV2FieldResponse[];
  recordPages: ReturnType<typeof tablesV2Hooks.useRecordPages>;
};
