import {
  FieldType,
  isNil,
  TABLE_V2_SORT_LIMITS,
  TableV2FieldResponse,
  TableV2Record,
  TableV2SortKey,
  TableV2SortOrder,
  tableV2Values,
} from '@activepieces/shared';
import {
  ColumnDef,
  ColumnOrderState,
  ColumnSizingState,
  ColumnSort,
  functionalUpdate,
  SortingState,
  Updater,
} from '@tanstack/react-table';
import { t } from 'i18next';
import { ArrowDownIcon, ArrowUpIcon, XIcon } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataGrid } from '@/components/custom/data-grid/data-grid';
import { useDataGrid } from '@/components/custom/data-grid/hooks/use-data-grid';
import { useDebouncedCallback } from '@/components/custom/data-grid/hooks/use-debounced-callback';
import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import {
  DataChangeDetails,
  DataGridColumnMeta,
} from '@/components/custom/data-grid/lib/data-grid-types';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { useElementSize } from '@/hooks/use-element-size';

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { tableV2ViewState } from '../lib/table-v2-view-state';

export function TableV2Grid({ tableExternalId, fields }: TableV2GridProps) {
  const [searchParams] = useSearchParams();
  const sorting = tableV2ViewState.readSorting({
    searchParams,
    fieldIds: fields.map((field) => field.externalId),
  });
  const sort = sorting.map(toSortKey);
  const recordPages = tablesV2Hooks.useRecordPages({ tableExternalId, sort });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {recordPages.isError ? (
        <DataFetchErrorState
          entity={t('records')}
          onRetry={() => recordPages.refetch()}
        />
      ) : recordPages.isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <LoadingSpinner />
        </div>
      ) : (
        <LoadedRecordsGrid
          tableExternalId={tableExternalId}
          fields={fields}
          recordPages={recordPages}
          sorting={sorting}
        />
      )}
    </div>
  );
}

function SortBar({ sorting, fields, onSortingChange }: SortBarProps) {
  const fieldNames = new Map(
    fields.map((field) => [field.externalId, field.name]),
  );
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-gray-11">{t('Sorted by')}</span>
      {sorting.map((columnSort) => (
        <span
          key={columnSort.id}
          className="flex items-center gap-1 rounded-md border border-gray-6 bg-gray-2 py-0.5 ps-2"
        >
          {columnSort.desc ? (
            <ArrowDownIcon className="size-3.5 text-gray-11" />
          ) : (
            <ArrowUpIcon className="size-3.5 text-gray-11" />
          )}
          {fieldNames.get(columnSort.id)}
          <Button
            variant="ghost"
            size="icon-xs"
            className="size-6"
            aria-label={t('Remove sort')}
            onClick={() =>
              onSortingChange(
                sorting.filter((other) => other.id !== columnSort.id),
              )
            }
          >
            <XIcon />
          </Button>
        </span>
      ))}
      <span className="text-xs text-gray-11">
        {t('{count} of {max} sorts', {
          count: sorting.length,
          max: TABLE_V2_SORT_LIMITS.maxKeys,
        })}
      </span>
      <Button variant="ghost" size="xs" onClick={() => onSortingChange([])}>
        {t('Clear')}
      </Button>
    </div>
  );
}

function LoadedRecordsGrid({
  tableExternalId,
  fields,
  recordPages,
  sorting,
}: LoadedRecordsGridProps) {
  const [, setSearchParams] = useSearchParams();
  const containerRef = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(containerRef);
  const saveCellChanges = tablesV2Hooks.useSaveCellChanges({
    tableExternalId,
    sort: sorting.map(toSortKey),
    fields,
  });
  const moveField = tablesV2Hooks.useMoveField({ tableExternalId });
  const rows = useMemo(
    () =>
      recordPages.data?.pages.flatMap((page) => page.data.map(toGridRow)) ?? [],
    [recordPages.data],
  );
  const columns = useMemo(() => fields.map(toColumn), [fields]);
  const [columnWidths, setColumnWidths] = useState<ColumnSizingState>(() =>
    tableV2ViewState.readColumnWidths({ tableExternalId }),
  );
  const saveColumnWidthsAfterResize = useDebouncedCallback(
    (columnWidths: ColumnSizingState) =>
      tableV2ViewState.saveColumnWidths({ tableExternalId, columnWidths }),
    SAVE_COLUMN_WIDTHS_DELAY_MS,
  );

  const { table, ...dataGridProps } = useDataGrid({
    columns,
    data: rows,
    getRowId: (row) => row[RECORD_ID_KEY],
    enableUndoRedo: true,
    enablePaste: true,
    manualSorting: true,
    maxMultiSortColCount: TABLE_V2_SORT_LIMITS.maxKeys,
    state: { sorting, columnSizing: columnWidths },
    onColumnSizingChange,
    onSortingChange,
    onDataChange,
    onColumnOrderChange,
    onRowsEndReached,
  });

  const { dataGridRef } = dataGridProps;

  function onColumnSizingChange(widthsOrUpdater: Updater<ColumnSizingState>) {
    const nextWidths = functionalUpdate(widthsOrUpdater, columnWidths);
    setColumnWidths(nextWidths);
    saveColumnWidthsAfterResize(nextWidths);
  }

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
    const movedFieldId = findMovedFieldId({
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
    if (recordPages.hasNextPage && !recordPages.isFetchingNextPage) {
      recordPages.fetchNextPage().catch(() => undefined);
    }
  }

  function onSortingChange(sortingOrUpdater: Updater<SortingState>) {
    const nextSorting = functionalUpdate(sortingOrUpdater, sorting);
    setSearchParams(
      (current) =>
        tableV2ViewState.withSorting({
          searchParams: current,
          sorting: nextSorting,
        }),
      { replace: true },
    );
    dataGridRef.current?.scrollTo({ top: 0 });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {sorting.length > 0 && (
        <SortBar
          sorting={sorting}
          fields={fields}
          onSortingChange={onSortingChange}
        />
      )}
      <div ref={containerRef} className="flex min-h-0 flex-1 flex-col">
        <DataGrid {...dataGridProps} table={table} height={height} />
      </div>
    </div>
  );
}

function findMovedFieldId({
  before,
  after,
}: {
  before: string[];
  after: string[];
}): string | undefined {
  return after.find((id, index) => {
    if (before[index] === id) {
      return false;
    }
    const beforeWithout = before.filter((candidate) => candidate !== id);
    const afterWithout = after.filter((candidate) => candidate !== id);
    return beforeWithout.every(
      (candidate, position) => candidate === afterWithout[position],
    );
  });
}

function toSortKey(columnSort: ColumnSort): TableV2SortKey {
  return {
    fieldExternalId: columnSort.id,
    order: columnSort.desc ? TableV2SortOrder.DESC : TableV2SortOrder.ASC,
  };
}

function toGridRow(record: TableV2Record): GridRow {
  return { ...record.fields, [RECORD_ID_KEY]: record.id };
}

function toColumn(
  field: TableV2FieldResponse,
): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: field.externalId,
    accessorFn: (row) => row[field.externalId],
    header: field.name,
    meta: {
      ...toColumnMeta(field),
      parseValue: (text) => toPastedCellValue({ field, text }),
    },
    minSize: 160,
  };
}

function toPastedCellValue({
  field,
  text,
}: {
  field: TableV2FieldResponse;
  text: string;
}): unknown {
  const { data, error } = tableV2Values.toFieldValue({
    type: field.type,
    options: field.type === FieldType.STATIC_DROPDOWN ? field.options : [],
    value: text,
    typecast: true,
  });
  if (!isNil(error) || isNil(data)) {
    return null;
  }
  switch (field.type) {
    case FieldType.NUMBER:
      return Number(data);
    case FieldType.STATIC_DROPDOWN:
      return field.options.find((option) => option.id === data)?.value ?? null;
    case FieldType.TEXT:
    case FieldType.DATE:
    case FieldType.DATETIME:
      return data;
  }
}

function toColumnMeta(field: TableV2FieldResponse): DataGridColumnMeta {
  switch (field.type) {
    case FieldType.NUMBER:
      return { label: field.name, variant: 'number' };
    case FieldType.DATE:
      return { label: field.name, variant: 'date' };
    case FieldType.DATETIME:
      return { label: field.name, variant: 'datetime' };
    case FieldType.STATIC_DROPDOWN:
      return {
        label: field.name,
        variant: 'select',
        options: field.options.map((option) => ({
          label: option.value,
          value: option.value,
        })),
      };
    case FieldType.TEXT:
      return { label: field.name, variant: 'long-text' };
  }
}

const RECORD_ID_KEY = '$recordId';
const SAVE_COLUMN_WIDTHS_DELAY_MS = 300;

type TableV2GridProps = {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
};

type GridRow = Record<string, unknown> & { [RECORD_ID_KEY]: string };

type SortBarProps = {
  sorting: SortingState;
  fields: TableV2FieldResponse[];
  onSortingChange: (sorting: SortingState) => void;
};

type LoadedRecordsGridProps = TableV2GridProps & {
  sorting: SortingState;
  recordPages: ReturnType<typeof tablesV2Hooks.useRecordPages>;
};
