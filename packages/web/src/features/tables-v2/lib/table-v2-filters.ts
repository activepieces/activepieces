import {
  FieldType,
  isNil,
  TABLE_V2_FILTER_LIMITS,
  TableV2FieldResponse,
  TableV2FilterCondition,
  TableV2FilterGroup,
  tableV2FilterGroup,
  TableV2FilterGroupOperator,
  TableV2FilterItem,
  TableV2FilterOperator,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { z } from 'zod';

function listOperatorsForFieldType(type: FieldType): TableV2FilterOperator[] {
  return OFFERED_OPERATORS[type];
}

function createEmptyFilter(field: TableV2FieldResponse): TableV2ViewFilter {
  return {
    fieldExternalId: field.externalId,
    operator: listOperatorsForFieldType(field.type)[0],
    value: null,
  };
}

function createEmptyFilterGroup(
  field: TableV2FieldResponse,
): TableV2ViewFilterGroup {
  return {
    operator: TableV2FilterGroupOperator.AND,
    items: [createEmptyFilter(field)],
  };
}

function findOperatorValueKind(
  operator: TableV2FilterOperator,
): FilterValueKind {
  switch (operator) {
    case TableV2FilterOperator.EXISTS:
    case TableV2FilterOperator.NOT_EXISTS:
      return FilterValueKind.NONE;
    case TableV2FilterOperator.ANY_OF:
    case TableV2FilterOperator.NONE_OF:
    case TableV2FilterOperator.ANY_OF_MATCH_CASE:
    case TableV2FilterOperator.NONE_OF_MATCH_CASE:
      return FilterValueKind.LIST;
    case TableV2FilterOperator.EQ:
    case TableV2FilterOperator.NEQ:
    case TableV2FilterOperator.GT:
    case TableV2FilterOperator.GTE:
    case TableV2FilterOperator.LT:
    case TableV2FilterOperator.LTE:
    case TableV2FilterOperator.CO:
    case TableV2FilterOperator.EQ_MATCH_CASE:
    case TableV2FilterOperator.NEQ_MATCH_CASE:
    case TableV2FilterOperator.CO_MATCH_CASE:
    case TableV2FilterOperator.NOT_CO:
    case TableV2FilterOperator.NOT_CO_MATCH_CASE:
    case TableV2FilterOperator.STARTS_WITH:
    case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
    case TableV2FilterOperator.ENDS_WITH:
    case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
      return FilterValueKind.SINGLE;
  }
}

function withOperator({
  filter,
  operator,
}: {
  filter: TableV2ViewFilter;
  operator: TableV2FilterOperator;
}): TableV2ViewFilter {
  const valueKind = findOperatorValueKind(filter.operator);
  const keepsValue =
    findOperatorValueKind(operator) === valueKind &&
    valueKind !== FilterValueKind.NONE;
  return { ...filter, operator, value: keepsValue ? filter.value : null };
}

function isComplete({ operator, value }: TableV2ViewFilter): boolean {
  switch (findOperatorValueKind(operator)) {
    case FilterValueKind.NONE:
      return true;
    case FilterValueKind.LIST:
      return Array.isArray(value) && value.length > 0;
    case FilterValueKind.SINGLE:
      return typeof value === 'string' && value.trim() !== '';
  }
}

function toRequestFilters({
  filters,
  fields,
}: {
  filters: TableV2ViewFilters;
  fields: TableV2FieldResponse[];
}): TableV2FilterGroup | undefined {
  const fieldTypeById = new Map(
    fields.map((field) => [field.externalId, field.type]),
  );
  const root: TableV2ViewFilterGroup = {
    operator: TableV2FilterGroupOperator.AND,
    items: isNil(filters.advanced)
      ? filters.simple
      : [...filters.simple, filters.advanced],
  };
  const items = toRequestItems({
    item: root,
    parentOperator: root.operator,
    fieldTypeById,
  });
  if (items.length === 0) {
    return undefined;
  }
  const [onlyItem] = items;
  return items.length === 1 && tableV2FilterGroup.isGroup(onlyItem)
    ? onlyItem
    : { operator: root.operator, items };
}

function toRequestItems({
  item,
  parentOperator,
  fieldTypeById,
}: {
  item: TableV2ViewFilterItem;
  parentOperator: TableV2FilterGroupOperator;
  fieldTypeById: Map<string, FieldType>;
}): TableV2FilterItem[] {
  if (isGroup(item)) {
    return joinedItems({
      operator: item.operator,
      parentOperator,
      items: item.items.flatMap((child) =>
        toRequestItems({
          item: child,
          parentOperator: item.operator,
          fieldTypeById,
        }),
      ),
    });
  }
  if (!isComplete(item) || !fieldTypeById.has(item.fieldExternalId)) {
    return [];
  }
  return joinedItems({
    operator: TableV2FilterGroupOperator.AND,
    parentOperator,
    items: toConditions({
      filter: item,
      fieldType: fieldTypeById.get(item.fieldExternalId),
    }),
  });
}

function joinedItems({
  operator,
  parentOperator,
  items,
}: {
  operator: TableV2FilterGroupOperator;
  parentOperator: TableV2FilterGroupOperator;
  items: TableV2FilterItem[];
}): TableV2FilterItem[] {
  return items.length <= 1 || operator === parentOperator
    ? items
    : [{ operator, items }];
}

function isGroup(item: TableV2ViewFilterItem): item is TableV2ViewFilterGroup {
  return 'items' in item;
}

function listGroupFilters(group: TableV2ViewFilterGroup): TableV2ViewFilter[] {
  return group.items.flatMap((item) =>
    isGroup(item) ? listGroupFilters(item) : [item],
  );
}

function toConditions({
  filter: { fieldExternalId, operator, value },
  fieldType,
}: {
  filter: TableV2ViewFilter;
  fieldType: FieldType | undefined;
}): TableV2FilterCondition[] {
  switch (operator) {
    case TableV2FilterOperator.EXISTS:
    case TableV2FilterOperator.NOT_EXISTS:
      return [{ fieldExternalId, operator }];
    case TableV2FilterOperator.ANY_OF:
    case TableV2FilterOperator.NONE_OF:
    case TableV2FilterOperator.ANY_OF_MATCH_CASE:
    case TableV2FilterOperator.NONE_OF_MATCH_CASE:
      return Array.isArray(value) ? [{ fieldExternalId, operator, value }] : [];
    case TableV2FilterOperator.EQ:
    case TableV2FilterOperator.GT:
    case TableV2FilterOperator.GTE:
    case TableV2FilterOperator.LT:
    case TableV2FilterOperator.LTE:
      if (typeof value !== 'string') {
        return [];
      }
      return fieldType === FieldType.DATETIME
        ? dayConditions({ fieldExternalId, operator, day: value })
        : [{ fieldExternalId, operator, value }];
    case TableV2FilterOperator.NEQ:
    case TableV2FilterOperator.CO:
    case TableV2FilterOperator.EQ_MATCH_CASE:
    case TableV2FilterOperator.NEQ_MATCH_CASE:
    case TableV2FilterOperator.CO_MATCH_CASE:
    case TableV2FilterOperator.NOT_CO:
    case TableV2FilterOperator.NOT_CO_MATCH_CASE:
    case TableV2FilterOperator.STARTS_WITH:
    case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
    case TableV2FilterOperator.ENDS_WITH:
    case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
      return typeof value === 'string'
        ? [{ fieldExternalId, operator, value }]
        : [];
  }
}

function filterOperatorLabel({
  operator,
  fieldType,
}: {
  operator: TableV2FilterOperator;
  fieldType: FieldType;
}): string {
  const isDate =
    fieldType === FieldType.DATE || fieldType === FieldType.DATETIME;
  const isNumber = fieldType === FieldType.NUMBER;
  switch (operator) {
    case TableV2FilterOperator.EQ:
    case TableV2FilterOperator.EQ_MATCH_CASE:
    case TableV2FilterOperator.ANY_OF:
    case TableV2FilterOperator.ANY_OF_MATCH_CASE:
      return isNumber ? '=' : t('Is');
    case TableV2FilterOperator.NEQ:
    case TableV2FilterOperator.NEQ_MATCH_CASE:
    case TableV2FilterOperator.NONE_OF:
    case TableV2FilterOperator.NONE_OF_MATCH_CASE:
      return isNumber ? '≠' : t('Is not');
    case TableV2FilterOperator.GT:
      return isDate ? t('Is after') : '>';
    case TableV2FilterOperator.GTE:
      return isDate ? t('Is on or after') : '≥';
    case TableV2FilterOperator.LT:
      return isDate ? t('Is before') : '<';
    case TableV2FilterOperator.LTE:
      return isDate ? t('Is on or before') : '≤';
    case TableV2FilterOperator.CO:
    case TableV2FilterOperator.CO_MATCH_CASE:
      return t('Contains');
    case TableV2FilterOperator.NOT_CO:
    case TableV2FilterOperator.NOT_CO_MATCH_CASE:
      return t('Does not contain');
    case TableV2FilterOperator.STARTS_WITH:
    case TableV2FilterOperator.STARTS_WITH_MATCH_CASE:
      return t('Starts with');
    case TableV2FilterOperator.ENDS_WITH:
    case TableV2FilterOperator.ENDS_WITH_MATCH_CASE:
      return t('Ends with');
    case TableV2FilterOperator.NOT_EXISTS:
      return t('Is empty');
    case TableV2FilterOperator.EXISTS:
      return t('Is not empty');
  }
}

function dayConditions({
  fieldExternalId,
  operator,
  day,
}: {
  fieldExternalId: string;
  operator:
    | TableV2FilterOperator.EQ
    | TableV2FilterOperator.GT
    | TableV2FilterOperator.GTE
    | TableV2FilterOperator.LT
    | TableV2FilterOperator.LTE;
  day: string;
}): TableV2FilterCondition[] {
  const dayStart = dayjs(day).startOf('day');
  const start = dayStart.toISOString();
  const nextStart = dayStart.add(1, 'day').toISOString();
  switch (operator) {
    case TableV2FilterOperator.EQ:
      return [
        { fieldExternalId, operator: TableV2FilterOperator.GTE, value: start },
        {
          fieldExternalId,
          operator: TableV2FilterOperator.LT,
          value: nextStart,
        },
      ];
    case TableV2FilterOperator.GT:
      return [
        {
          fieldExternalId,
          operator: TableV2FilterOperator.GTE,
          value: nextStart,
        },
      ];
    case TableV2FilterOperator.GTE:
      return [{ fieldExternalId, operator, value: start }];
    case TableV2FilterOperator.LT:
      return [{ fieldExternalId, operator, value: start }];
    case TableV2FilterOperator.LTE:
      return [
        {
          fieldExternalId,
          operator: TableV2FilterOperator.LT,
          value: nextStart,
        },
      ];
  }
}

const DATE_OPERATORS = [
  TableV2FilterOperator.EQ,
  TableV2FilterOperator.LT,
  TableV2FilterOperator.GT,
  TableV2FilterOperator.LTE,
  TableV2FilterOperator.GTE,
  TableV2FilterOperator.NOT_EXISTS,
  TableV2FilterOperator.EXISTS,
];

const OFFERED_OPERATORS: Record<FieldType, TableV2FilterOperator[]> = {
  [FieldType.TEXT]: [
    TableV2FilterOperator.CO,
    TableV2FilterOperator.EQ,
    TableV2FilterOperator.NEQ,
    TableV2FilterOperator.NOT_CO,
    TableV2FilterOperator.STARTS_WITH,
    TableV2FilterOperator.ENDS_WITH,
    TableV2FilterOperator.NOT_EXISTS,
    TableV2FilterOperator.EXISTS,
  ],
  [FieldType.NUMBER]: [
    TableV2FilterOperator.EQ,
    TableV2FilterOperator.NEQ,
    TableV2FilterOperator.GT,
    TableV2FilterOperator.LT,
    TableV2FilterOperator.GTE,
    TableV2FilterOperator.LTE,
    TableV2FilterOperator.NOT_EXISTS,
    TableV2FilterOperator.EXISTS,
  ],
  [FieldType.DATE]: DATE_OPERATORS,
  [FieldType.DATETIME]: DATE_OPERATORS,
  [FieldType.STATIC_DROPDOWN]: [
    TableV2FilterOperator.ANY_OF,
    TableV2FilterOperator.NONE_OF,
    TableV2FilterOperator.NOT_EXISTS,
    TableV2FilterOperator.EXISTS,
  ],
};

export enum FilterValueKind {
  NONE = 'NONE',
  SINGLE = 'SINGLE',
  LIST = 'LIST',
}

function updateFiltersForOptionNameChanges({
  filters,
  changes,
}: {
  filters: TableV2ViewFilters;
  changes: OptionNameChanges;
}): TableV2ViewFilters {
  return {
    simple: filters.simple.flatMap((condition) =>
      updateConditionForOptionNameChanges({ condition, changes }),
    ),
    advanced: isNil(filters.advanced)
      ? null
      : {
          ...filters.advanced,
          items: updateItemsForOptionNameChanges({
            items: filters.advanced.items,
            changes,
          }),
        },
  };
}

function updateItemsForOptionNameChanges({
  items,
  changes,
}: {
  items: TableV2ViewFilterItem[];
  changes: OptionNameChanges;
}): TableV2ViewFilterItem[] {
  return items.flatMap((item): TableV2ViewFilterItem[] =>
    isGroup(item)
      ? [
          {
            ...item,
            items: updateItemsForOptionNameChanges({
              items: item.items,
              changes,
            }),
          },
        ]
      : updateConditionForOptionNameChanges({ condition: item, changes }),
  );
}

function updateConditionForOptionNameChanges({
  condition,
  changes,
}: {
  condition: TableV2ViewFilter;
  changes: OptionNameChanges;
}): TableV2ViewFilter[] {
  if (
    condition.fieldExternalId !== changes.fieldExternalId ||
    !Array.isArray(condition.value)
  ) {
    return [condition];
  }
  const keptNames = condition.value.filter(
    (name) => !changes.deletedOptionNames.has(name),
  );
  if (keptNames.length === 0 && condition.value.length > 0) {
    return [];
  }
  return [
    {
      ...condition,
      value: keptNames.map(
        (name) => changes.renamedOptionNames.get(name) ?? name,
      ),
    },
  ];
}

export const tableV2Filters = {
  advancedFilterMaxLayers: TABLE_V2_FILTER_LIMITS.maxDepth - 1,
  isGroup,
  listGroupFilters,
  listOperatorsForFieldType,
  findOperatorValueKind,
  withOperator,
  isComplete,
  toRequestFilters,
  createEmptyFilter,
  createEmptyFilterGroup,
  filterOperatorLabel,
  updateFiltersForOptionNameChanges,
};

export type TableV2ViewFilter = z.infer<typeof TableV2ViewFilter>;
export const TableV2ViewFilter = z.object({
  fieldExternalId: z.string(),
  operator: z.enum(TableV2FilterOperator),
  value: z.union([z.string(), z.array(z.string()), z.null()]),
});

export type TableV2ViewFilterGroup = {
  operator: TableV2FilterGroupOperator;
  items: TableV2ViewFilterItem[];
};
export const TableV2ViewFilterGroup: z.ZodType<TableV2ViewFilterGroup> =
  z.object({
    operator: z.enum(TableV2FilterGroupOperator),
    get items() {
      return z.array(z.union([TableV2ViewFilter, TableV2ViewFilterGroup]));
    },
  });

export type TableV2ViewFilterItem = TableV2ViewFilter | TableV2ViewFilterGroup;

export type TableV2ViewFilters = z.infer<typeof TableV2ViewFilters>;
export const TableV2ViewFilters = z.object({
  simple: z.array(TableV2ViewFilter),
  advanced: TableV2ViewFilterGroup.nullable(),
});

export type OptionNameChanges = {
  fieldExternalId: string;
  renamedOptionNames: Map<string, string>;
  deletedOptionNames: Set<string>;
};
