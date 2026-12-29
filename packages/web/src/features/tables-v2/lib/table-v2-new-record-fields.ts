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
  const fieldByExternalId = new Map(
    fields.map((field) => [field.externalId, field]),
  );
  const filled = tableV2FilterGroup.conditionsOf(filters).map((condition) => {
    const field = fieldByExternalId.get(condition.fieldExternalId);
    return {
      fieldExternalId: condition.fieldExternalId,
      value: isNil(field)
        ? undefined
        : buildNewRecordValue({ condition, field }),
    };
  });
  const valuesByFieldExternalId = Map.groupBy(
    filled.filter(({ value }) => !isNil(value)),
    ({ fieldExternalId }) => fieldExternalId,
  );
  const hasConflict = [...valuesByFieldExternalId.values()].some(
    (fieldValues) => new Set(fieldValues.map(({ value }) => value)).size > 1,
  );
  return {
    fields: Object.fromEntries(
      [...valuesByFieldExternalId].map(([fieldExternalId, fieldValues]) => [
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

function buildNewRecordValue({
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
    case TableV2FilterOperator.GT:
    case TableV2FilterOperator.LT:
      return buildNewRecordValueForComparisonFilter({
        field,
        filterValue: condition.value,
        operator: condition.operator,
      });
  }
}

function buildNewRecordValueForComparisonFilter({
  field,
  filterValue,
  operator,
}: {
  field: TableV2FieldResponse;
  filterValue: string | number;
  operator: TableV2FilterOperator;
}): unknown {
  const isGreaterThan = operator === TableV2FilterOperator.GT;
  const isLessThan = operator === TableV2FilterOperator.LT;
  switch (field.type) {
    case FieldType.TEXT:
    case FieldType.STATIC_DROPDOWN:
      return isGreaterThan || isLessThan ? undefined : String(filterValue);
    case FieldType.NUMBER: {
      const number = Number(filterValue);
      if (!Number.isFinite(number)) {
        return undefined;
      }
      if (isGreaterThan) {
        return number + 1;
      }
      return isLessThan ? number - 1 : number;
    }
    case FieldType.DATE:
      return findDayPassingComparison({ filterValue, operator }).format(
        'YYYY-MM-DD',
      );
    case FieldType.DATETIME:
      return findDayPassingComparison({ filterValue, operator }).toISOString();
  }
}

function findDayPassingComparison({
  filterValue,
  operator,
}: {
  filterValue: string | number;
  operator: TableV2FilterOperator;
}): dayjs.Dayjs {
  const filterDay = dayjs(filterValue);
  if (operator === TableV2FilterOperator.GT) {
    return filterDay.add(1, 'day');
  }
  return operator === TableV2FilterOperator.LT
    ? filterDay.subtract(1, 'day')
    : filterDay;
}

export const tableV2NewRecordFields = {
  toNewRecordFields,
};

type NewRecordFields = {
  fields: Record<string, unknown>;
  matchesFilters: boolean;
};
