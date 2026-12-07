import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2FilterCondition,
  TableV2FilterGroup,
  tableV2FilterGroup,
  TableV2FilterGroupOperator,
  TableV2FilterOperator,
} from '@activepieces/shared';
import dayjs from 'dayjs';

function toNewRecordFields({
  filters,
  fields,
}: {
  filters: TableV2FilterGroup | undefined;
  fields: TableV2FieldResponse[];
}): NewRecordFields {
  if (isNil(filters)) {
    return { fields: {}, matchesFilters: true };
  }
  if (hasOrGroup(filters)) {
    return { fields: {}, matchesFilters: false };
  }
  const fieldById = new Map(fields.map((field) => [field.externalId, field]));
  const filled = tableV2FilterGroup.conditionsOf(filters).map((condition) => {
    const field = fieldById.get(condition.fieldExternalId);
    return {
      fieldExternalId: condition.fieldExternalId,
      value: isNil(field) ? undefined : newRecordValueOf({ condition, field }),
    };
  });
  const valuesByFieldId = Map.groupBy(
    filled.filter(({ value }) => !isNil(value)),
    ({ fieldExternalId }) => fieldExternalId,
  );
  const hasConflict = [...valuesByFieldId.values()].some(
    (fieldValues) => new Set(fieldValues.map(({ value }) => value)).size > 1,
  );
  return {
    fields: Object.fromEntries(
      [...valuesByFieldId].map(([fieldExternalId, fieldValues]) => [
        fieldExternalId,
        fieldValues[0]?.value,
      ]),
    ),
    matchesFilters:
      !hasConflict && filled.every(({ value }) => value !== undefined),
  };
}

function hasOrGroup(group: TableV2FilterGroup): boolean {
  return (
    group.operator === TableV2FilterGroupOperator.OR ||
    group.items.some(
      (item) => tableV2FilterGroup.isGroup(item) && hasOrGroup(item),
    )
  );
}

function newRecordValueOf({
  condition,
  field,
}: {
  condition: TableV2FilterCondition;
  field: TableV2FieldResponse;
}): unknown {
  switch (condition.operator) {
    case TableV2FilterOperator.NOT_EXISTS:
    case TableV2FilterOperator.NEQ:
    case TableV2FilterOperator.NEQ_MATCH_CASE:
    case TableV2FilterOperator.NOT_CO:
    case TableV2FilterOperator.NOT_CO_MATCH_CASE:
    case TableV2FilterOperator.NONE_OF:
    case TableV2FilterOperator.NONE_OF_MATCH_CASE:
      return null;
    case TableV2FilterOperator.EXISTS:
      return field.type === FieldType.STATIC_DROPDOWN
        ? field.options[0]?.value
        : undefined;
    case TableV2FilterOperator.ANY_OF:
    case TableV2FilterOperator.ANY_OF_MATCH_CASE:
      return condition.value[0];
    case TableV2FilterOperator.EQ:
    case TableV2FilterOperator.EQ_MATCH_CASE:
    case TableV2FilterOperator.CO:
    case TableV2FilterOperator.CO_MATCH_CASE:
    case TableV2FilterOperator.STARTS_WITH:
    case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
    case TableV2FilterOperator.ENDS_WITH:
    case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
    case TableV2FilterOperator.GTE:
    case TableV2FilterOperator.LTE:
      return shiftedValueOf({ field, value: condition.value, step: 0 });
    case TableV2FilterOperator.GT:
      return shiftedValueOf({ field, value: condition.value, step: 1 });
    case TableV2FilterOperator.LT:
      return shiftedValueOf({ field, value: condition.value, step: -1 });
  }
}

function shiftedValueOf({
  field,
  value,
  step,
}: {
  field: TableV2FieldResponse;
  value: string | number;
  step: number;
}): unknown {
  switch (field.type) {
    case FieldType.TEXT:
    case FieldType.STATIC_DROPDOWN:
      return step === 0 ? String(value) : undefined;
    case FieldType.NUMBER: {
      const number = Number(value);
      return Number.isFinite(number) ? number + step : undefined;
    }
    case FieldType.DATE:
      return dayjs(value).add(step, 'day').format('YYYY-MM-DD');
    case FieldType.DATETIME:
      return dayjs(value).add(step, 'day').toISOString();
  }
}

export const tableV2NewRecordFields = {
  toNewRecordFields,
};

type NewRecordFields = {
  fields: Record<string, unknown>;
  matchesFilters: boolean;
};
