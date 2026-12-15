import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2Record,
  tableV2Values,
} from '@activepieces/shared';

import { dataGridCellValues } from '@/components/custom/data-grid/lib/data-grid-cell-values';

function toGridRow(record: TableV2Record): GridRow {
  const cached = gridRowByRecord.get(record);
  if (cached) {
    return cached;
  }
  const row = { ...record.fields, [RECORD_ID_KEY]: record.id };
  gridRowByRecord.set(record, row);
  return row;
}

function toRecordFields(row: GridRow): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== RECORD_ID_KEY),
  );
}

function readRecordId(row: GridRow): string {
  return row[RECORD_ID_KEY];
}

function parseCellValueForGrid({
  field,
  value,
}: {
  field: TableV2FieldResponse;
  value: unknown;
}): unknown {
  const { data, error } = tableV2Values.parseCellValueForDatabase({
    type: field.type,
    options: field.type === FieldType.STATIC_DROPDOWN ? field.options : [],
    value,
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

function findRecordTitle({
  fields,
  hiddenFieldIds,
  values,
}: {
  fields: Pick<TableV2FieldResponse, 'externalId' | 'type'>[];
  hiddenFieldIds: string[];
  values: Record<string, unknown>;
}): string | null {
  const titleField = fields.find(
    (field) => !hiddenFieldIds.includes(field.externalId),
  );
  const value = isNil(titleField) ? null : values[titleField.externalId];
  if (isNil(titleField) || isNil(value) || value === '') {
    return null;
  }
  switch (titleField.type) {
    case FieldType.DATE:
      return dataGridCellValues.formatDateForDisplay(value);
    case FieldType.DATETIME:
      return dataGridCellValues.formatDateTimeForDisplay(value);
    case FieldType.TEXT:
    case FieldType.NUMBER:
    case FieldType.STATIC_DROPDOWN:
      return String(value);
  }
}

const RECORD_ID_KEY = '$recordId';
const gridRowByRecord = new WeakMap<TableV2Record, GridRow>();

export const tableV2GridRows = {
  toGridRow,
  toRecordFields,
  readRecordId,
  parseCellValueForGrid,
  findRecordTitle,
};

export type GridRow = Record<string, unknown> & { [RECORD_ID_KEY]: string };
