import {
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2FilterCondition,
  TableV2FilterOperator,
  tableV2Values,
} from '@activepieces/shared';

function acceptsValue({
  condition,
  field,
  value,
}: {
  condition: TableV2FilterCondition;
  field: TableV2FieldResponse;
  value: unknown;
}): boolean {
  const positiveOperator = POSITIVE_OPERATOR_BY_NEGATIVE.get(
    condition.operator,
  );
  const matches = matchesPositiveOperator({
    operator: positiveOperator ?? condition.operator,
    filterValues: listFilterValues(condition),
    field,
    value,
  });
  return isNil(positiveOperator) ? matches : !matches;
}

function listFilterValues(
  condition: TableV2FilterCondition,
): (string | number)[] {
  switch (condition.operator) {
    case TableV2FilterOperator.EXISTS:
    case TableV2FilterOperator.NOT_EXISTS:
      return [];
    case TableV2FilterOperator.ANY_OF:
    case TableV2FilterOperator.NONE_OF:
    case TableV2FilterOperator.ANY_OF_MATCH_CASE:
    case TableV2FilterOperator.NONE_OF_MATCH_CASE:
      return condition.value;
    default:
      return [condition.value];
  }
}

function matchesPositiveOperator({
  operator,
  filterValues,
  field,
  value,
}: {
  operator: TableV2FilterOperator;
  filterValues: (string | number)[];
  field: TableV2FieldResponse;
  value: unknown;
}): boolean {
  switch (field.type) {
    case FieldType.TEXT:
    case FieldType.STATIC_DROPDOWN: {
      const text = toRecordText({ field, value });
      return (
        !isNil(text) &&
        (operator === TableV2FilterOperator.EXISTS ||
          filterValues.some((filterValue) =>
            compareTexts({
              operator,
              text,
              filterText: String(filterValue).trim(),
            }),
          ))
      );
    }
    case FieldType.NUMBER:
    case FieldType.DATE:
    case FieldType.DATETIME: {
      const comparable = toComparable({ type: field.type, value });
      return (
        !isNil(comparable) &&
        (operator === TableV2FilterOperator.EXISTS ||
          filterValues.some((filterValue) => {
            const filterComparable = toComparable({
              type: field.type,
              value: filterValue,
            });
            return (
              !isNil(filterComparable) &&
              compareNumbers({ operator, comparable, filterComparable })
            );
          }))
      );
    }
  }
}

function toRecordText({
  field,
  value,
}: {
  field: TableV2FieldResponse;
  value: unknown;
}): string | null {
  if (field.type !== FieldType.STATIC_DROPDOWN) {
    return isNil(value) || value === '' ? null : String(value);
  }
  const { data: optionId } = tableV2Values.parseCellValueForDatabase({
    type: field.type,
    options: field.options,
    value,
    typecast: true,
  });
  return field.options.find((option) => option.id === optionId)?.value ?? null;
}

function toComparable({
  type,
  value,
}: {
  type: FieldType;
  value: unknown;
}): number | null {
  const { data } = tableV2Values.parseCellValueForDatabase({
    type,
    options: [],
    value,
    typecast: true,
  });
  if (isNil(data)) {
    return null;
  }
  return type === FieldType.NUMBER ? Number(data) : Date.parse(data);
}

function compareTexts({
  operator,
  text,
  filterText,
}: {
  operator: TableV2FilterOperator;
  text: string;
  filterText: string;
}): boolean {
  const lowerText = text.toLowerCase();
  const lowerFilterText = filterText.toLowerCase();
  switch (operator) {
    case TableV2FilterOperator.EQ:
    case TableV2FilterOperator.ANY_OF:
      return lowerText === lowerFilterText;
    case TableV2FilterOperator.EQ_MATCH_CASE:
    case TableV2FilterOperator.ANY_OF_MATCH_CASE:
      return text === filterText;
    case TableV2FilterOperator.CO:
      return lowerText.includes(lowerFilterText);
    case TableV2FilterOperator.CO_MATCH_CASE:
      return text.includes(filterText);
    case TableV2FilterOperator.STARTS_WITH:
      return lowerText.startsWith(lowerFilterText);
    case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
      return text.startsWith(filterText);
    case TableV2FilterOperator.ENDS_WITH:
      return lowerText.endsWith(lowerFilterText);
    case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
      return text.endsWith(filterText);
    default:
      return false;
  }
}

function compareNumbers({
  operator,
  comparable,
  filterComparable,
}: {
  operator: TableV2FilterOperator;
  comparable: number;
  filterComparable: number;
}): boolean {
  switch (operator) {
    case TableV2FilterOperator.EQ:
      return comparable === filterComparable;
    case TableV2FilterOperator.GT:
      return comparable > filterComparable;
    case TableV2FilterOperator.GTE:
      return comparable >= filterComparable;
    case TableV2FilterOperator.LT:
      return comparable < filterComparable;
    case TableV2FilterOperator.LTE:
      return comparable <= filterComparable;
    default:
      return false;
  }
}

const POSITIVE_OPERATOR_BY_NEGATIVE: ReadonlyMap<
  TableV2FilterOperator,
  TableV2FilterOperator
> = new Map([
  [TableV2FilterOperator.NOT_EXISTS, TableV2FilterOperator.EXISTS],
  [TableV2FilterOperator.NEQ, TableV2FilterOperator.EQ],
  [TableV2FilterOperator.NEQ_MATCH_CASE, TableV2FilterOperator.EQ_MATCH_CASE],
  [TableV2FilterOperator.NOT_CO, TableV2FilterOperator.CO],
  [
    TableV2FilterOperator.NOT_CO_MATCH_CASE,
    TableV2FilterOperator.CO_MATCH_CASE,
  ],
  [TableV2FilterOperator.NONE_OF, TableV2FilterOperator.ANY_OF],
  [
    TableV2FilterOperator.NONE_OF_MATCH_CASE,
    TableV2FilterOperator.ANY_OF_MATCH_CASE,
  ],
]);

export const tableV2FilterCondition = {
  acceptsValue,
};
