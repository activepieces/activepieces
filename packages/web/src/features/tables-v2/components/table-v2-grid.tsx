import { isNil } from '@activepieces/core-utils';
import {
  FieldType,
  TableV2FieldResponse,
  TableV2Record,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { useEffect, useMemo, useRef } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';
import { LoadingSpinner } from '@/components/custom/spinner';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';

export function TableV2Grid({ tableExternalId, fields }: LoadedRecordsGridProps) {
  const recordPages = tablesV2Hooks.useRecordPages({ tableExternalId });
  const containerRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(containerRef);

  const rows = useMemo(
    () =>
      recordPages.data?.pages.flatMap((page) => page.data) ??
      [],
    [recordPages.data],
  );
  const columns = useMemo(() => fields.map(toColumn), [fields]);

  const { table, ...dataGridProps } = useDataGrid({
    columns,
    data: rows,
    getRowId: (row) => row.id,
    readOnly: true,
  });

  const { dataGridRef } = dataGridProps;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isPending } =
    recordPages;

  useEffect(() => {
    const scrollElement = dataGridRef.current;
    if (isNil(scrollElement)) {
      return;
    }
    const loadNextPageNearBottom = () => {
      const distanceToBottom =
        scrollElement.scrollHeight -
        scrollElement.scrollTop -
        scrollElement.clientHeight;
      if (
        distanceToBottom < LOAD_NEXT_PAGE_DISTANCE_PX &&
        hasNextPage &&
        !isFetchingNextPage
      ) {
        fetchNextPage().catch(() => undefined);
      }
    };
    scrollElement.addEventListener('scroll', loadNextPageNearBottom, {
      passive: true,
    });
    return () =>
      scrollElement.removeEventListener('scroll', loadNextPageNearBottom);
  }, [dataGridRef, hasNextPage, isFetchingNextPage, fetchNextPage, isPending]);

  return (
    <div ref={containerRef} className="flex min-h-0 flex-1 flex-col">
      {recordPages.isError ? (
        <DataFetchErrorState
          entity={t('records')}
          onRetry={() => recordPages.refetch()}
        />
      ) : isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <LoadingSpinner />
        </div>
      ) : (
        <DataGrid {...dataGridProps} table={table} height={height} />
      )}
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
    case FieldType.TEXT:
    case FieldType.DATETIME:
    case FieldType.STATIC_DROPDOWN:
      return { label: field.name, variant: 'text' };
  }
}

const LOAD_NEXT_PAGE_DISTANCE_PX = 600;

type LoadedRecordsGridProps = {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
};
