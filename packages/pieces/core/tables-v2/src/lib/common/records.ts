import { isNil, isObject, TABLE_V2_LIST_FILTER_OPERATORS, TABLE_V2_RECORD_LIMITS, TableV2FilterGroupOperator, TableV2FilterOperator, TableV2Record, TableV2SortOrder } from '@activepieces/pieces-framework';
import { TablesV2FieldWithOptions, TablesV2FilterCondition, TablesV2FilterGroup, TablesV2FormattedRecord, TablesV2SortKey } from './types';

function formatRecord({ record, fields }: { record: TableV2Record; fields: TablesV2FieldWithOptions[] }): TablesV2FormattedRecord {
  const nameByExternalId = new Map(fields.map((field) => [field.externalId, field.name]));
  return {
    id: record.id,
    created: record.created,
    updated: record.updated,
    fields: Object.fromEntries(
      Object.entries(record.fields).map(([externalId, value]) => [externalId, { name: nameByExternalId.get(externalId) ?? externalId, value }]),
    ),
  };
}

function convertKeysToExternalIds({ fields, values }: { fields: TablesV2FieldWithOptions[]; values: Record<string, unknown> }): Record<string, unknown> {
  const externalIds = new Set(fields.map((field) => field.externalId));
  const externalIdByName = new Map(fields.map((field) => [field.name, field.externalId]));
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [externalIds.has(key) ? key : externalIdByName.get(key) ?? key, value]),
  );
}

function parseRecordsJson({ json, fields }: { json: unknown; fields: TablesV2FieldWithOptions[] }): Record<string, unknown>[] {
  const items = Array.isArray(json) ? json : [json];
  if (items.length === 0) {
    throw new Error('Records is empty. Give at least one record.');
  }
  if (items.length > TABLE_V2_RECORD_LIMITS.maxPerRequest) {
    throw new Error(
      `Records has ${items.length} records, and one step adds at most ${TABLE_V2_RECORD_LIMITS.maxPerRequest}. Split the list with Data Mapper's Split List into Batches, then add each batch in a Loop on Items.`,
    );
  }
  return items.map((item, index) => {
    if (!isObject(item)) {
      throw new Error(`Record ${index} is not an object. Give each record as an object of Field external id or Field name to value.`);
    }
    return convertKeysToExternalIds({ fields, values: item });
  });
}

function pickFilledValues({ fields, values }: { fields: TablesV2FieldWithOptions[]; values: Record<string, unknown> }): Record<string, unknown> {
  return Object.fromEntries(
    fields
      .filter((field) => !isNil(values[field.externalId]) && values[field.externalId] !== '')
      .map((field) => [field.externalId, values[field.externalId]]),
  );
}

function convertConditionInputsToFilterGroup({ conditionInputs, match }: { conditionInputs: unknown[]; match: unknown }): TablesV2FilterGroup | undefined {
  if (conditionInputs.length === 0) {
    return undefined;
  }
  return {
    operator: match === TableV2FilterGroupOperator.OR ? TableV2FilterGroupOperator.OR : TableV2FilterGroupOperator.AND,
    items: conditionInputs.map((conditionInput, index) => convertConditionInputToFilterCondition({ conditionInput, index })),
  };
}

function convertSortInputsToSortKeys({ sortInputs }: { sortInputs: unknown[] }): TablesV2SortKey[] | undefined {
  if (sortInputs.length === 0) {
    return undefined;
  }
  return sortInputs.map((sortInput, index) => {
    if (!isObject(sortInput) || typeof sortInput['field'] !== 'string') {
      throw new Error(`Sort entry ${index + 1} has no Field.`);
    }
    return { fieldExternalId: sortInput['field'], order: sortInput['order'] === TableV2SortOrder.DESC ? TableV2SortOrder.DESC : TableV2SortOrder.ASC };
  });
}

function convertRecordsToCsv({ fields, records }: { fields: TablesV2FieldWithOptions[]; records: TableV2Record[] }): string {
  const header = fields.map((field) => convertValueToCsvCell(field.name)).join(',');
  const recordLines = records.map((record) => fields.map((field) => convertValueToCsvCell(record.fields[field.externalId])).join(','));
  return [header, ...recordLines].join('\n');
}

function convertConditionInputToFilterCondition({ conditionInput, index }: { conditionInput: unknown; index: number }): TablesV2FilterCondition {
  if (!isObject(conditionInput) || typeof conditionInput['field'] !== 'string' || !isOperator(conditionInput['operator'])) {
    throw new Error(`Condition ${index + 1} needs a Field and an operator.`);
  }
  const fieldExternalId = conditionInput['field'];
  const operator = conditionInput['operator'];
  if (operator === TableV2FilterOperator.EXISTS || operator === TableV2FilterOperator.NOT_EXISTS) {
    return { fieldExternalId, operator };
  }
  const value = isNil(conditionInput['value']) ? '' : String(conditionInput['value']);
  if (TABLE_V2_LIST_FILTER_OPERATORS.some((listOperator) => listOperator === operator)) {
    return { fieldExternalId, operator, value: value.split(',').map((item) => item.trim()).filter((item) => item.length > 0) };
  }
  return { fieldExternalId, operator, value };
}

function isOperator(value: unknown): value is TableV2FilterOperator {
  return Object.values<unknown>(TableV2FilterOperator).includes(value);
}

function convertValueToCsvCell(value: unknown): string {
  if (isNil(value)) {
    return '';
  }
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const tablesV2Records = {
  formatRecord,
  convertKeysToExternalIds,
  parseRecordsJson,
  pickFilledValues,
  convertConditionInputsToFilterGroup,
  convertSortInputsToSortKeys,
  convertRecordsToCsv,
};
