import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2Record,
  tableV2Values,
} from '@activepieces/shared';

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

const RECORD_ID_KEY = '$recordId';
const gridRowByRecord = new WeakMap<TableV2Record, GridRow>();

export const tableV2GridRows = {
  toGridRow,
  toRecordFields,
  readRecordId,
  parseCellValueForGrid,
};

export type GridRow = Record<string, unknown> & { [RECORD_ID_KEY]: string };
