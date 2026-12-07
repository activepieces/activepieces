import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2Record,
  TableV2SortKey,
  TableV2SortOrder,
  tableV2Values,
} from '@activepieces/shared';
import {
  ColumnDef,
  ColumnSizingState,
  ColumnSort,
  functionalUpdate,
  Updater,
} from '@tanstack/react-table';
import { useMemo, useState } from 'react';

import { useDebouncedCallback } from '@/components/custom/data-grid/hooks/use-debounced-callback';
import { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import { DataGridColumnMeta } from '@/components/custom/data-grid/lib/data-grid-types';

import { tableV2FieldType } from '../lib/table-v2-field-type';
import { tableV2ViewState } from '../lib/table-v2-view-state';

function useColumnLayout({
  tableExternalId,
  fields,
}: {
  tableExternalId: string;
  fields: TableV2FieldResponse[];
}) {
  const columns = useMemo(
    () => fields.map((field) => toColumn({ field })),
    [fields],
  );
  const [columnWidths, setColumnWidths] = useState<ColumnSizingState>(() =>
    tableV2ViewState.readColumnWidths({ tableExternalId }),
  );
  const saveColumnWidthsAfterResize = useDebouncedCallback(
    (columnWidths: ColumnSizingState) =>
      tableV2ViewState.saveColumnWidths({ tableExternalId, columnWidths }),
    SAVE_COLUMN_WIDTHS_DELAY_MS,
  );

  function onColumnSizingChange(widthsOrUpdater: Updater<ColumnSizingState>) {
    const nextWidths = functionalUpdate(widthsOrUpdater, columnWidths);
    setColumnWidths(nextWidths);
    saveColumnWidthsAfterResize(nextWidths);
  }

  return {
    columns,
    columnWidths,
    onColumnSizingChange,
  };
}

function toSortKey(columnSort: ColumnSort): TableV2SortKey {
  return {
    fieldExternalId: columnSort.id,
    order: columnSort.desc ? TableV2SortOrder.DESC : TableV2SortOrder.ASC,
  };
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

function toGridRow(record: TableV2Record): GridRow {
  const cached = gridRowByRecord.get(record);
  if (cached) {
    return cached;
  }
  const row = { ...record.fields, [RECORD_ID_KEY]: record.id };
  gridRowByRecord.set(record, row);
  return row;
}

function recordIdOf(row: GridRow): string {
  return row[RECORD_ID_KEY];
}

function toColumn({
  field,
}: {
  field: TableV2FieldResponse;
}): ColumnDef<DataGridFeatures, GridRow> {
  return {
    id: field.externalId,
    accessorFn: (row) => row[field.externalId],
    header: field.name,
    meta: {
      ...toColumnMeta(field),
      icon: tableV2FieldType.iconOf(field.type),
      iconLabel: tableV2FieldType.labelOf(field.type),
      description: field.description ?? undefined,
      parseValue: (text) => toPastedCellValue({ field, text }),
    },
    minSize: FIELD_MIN_WIDTH,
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
const FIELD_MIN_WIDTH = 160;
const SAVE_COLUMN_WIDTHS_DELAY_MS = 300;
const gridRowByRecord = new WeakMap<TableV2Record, GridRow>();

export const tableV2GridColumns = {
  useColumnLayout,
  toSortKey,
  findMovedFieldId,
  toGridRow,
  recordIdOf,
  toColumn,
};

export type GridRow = Record<string, unknown> & { [RECORD_ID_KEY]: string };
