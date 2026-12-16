import {
  createAction,
  DynamicPropsValue,
  isNil,
  isObject,
  PieceAuth,
  Property,
  spreadIfDefined,
  TableV2FilterGroupOperator,
  TableV2FilterOperator,
  TableV2SortOrder,
} from '@activepieces/pieces-framework';
import { tablesV2Client } from '../common/client';
import { tablesV2Props } from '../common/props';
import { tablesV2Records } from '../common/records';
import { TablesV2FieldWithOptions, TablesV2FilterMode } from '../common/types';

export const findRecords = createAction({
  audience: 'both',
  name: 'find_records',
  classification: 'SEARCH',
  displayName: 'Find Records',
  description: 'Find records that match your conditions, with sort and a limit.',
  aiMetadata: {
    description:
      'Searches the records of an Activepieces Table with conditions (all or any must match) or an Advanced filter JSON with nested AND/OR groups, sorted by up to 10 Fields, and returns up to Limit records (default 1,000; empty reads every record). Use it to find record ids for Get Record, Update Record or Delete Records. Read-only and idempotent.',
    idempotent: true,
  },
  auth: PieceAuth.None(),
  props: {
    tableExternalId: tablesV2Props.tableExternalId,
    filterMode: Property.StaticDropdown({
      displayName: 'Filter Mode',
      description: 'Simple: a list of conditions. Advanced: the filter as JSON, with nested AND/OR groups.',
      required: true,
      defaultValue: TablesV2FilterMode.SIMPLE,
      options: {
        options: [
          { label: 'Simple', value: TablesV2FilterMode.SIMPLE },
          { label: 'Advanced (JSON)', value: TablesV2FilterMode.ADVANCED },
        ],
      },
    }),
    query: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Search',
      required: false,
      refreshers: ['tableExternalId', 'filterMode'],
      props: async (propsValue, context): Promise<DynamicPropsValue> => {
        const fields = await tablesV2Props.listTableFields({ server: context.server, table: propsValue['tableExternalId'] });
        if (fields === null) {
          return {};
        }
        return {
          ...(propsValue['filterMode'] === TablesV2FilterMode.ADVANCED ? buildAdvancedFilterProps() : buildSimpleFilterProps({ fields })),
          ...buildSortAndFieldProps({ fields }),
        };
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'The most records to return. Clear it to return every matching record; a very large table can make the run slow or too big.',
      required: false,
      defaultValue: 1000,
    }),
  },
  async run({ propsValue, server }) {
    const { tableExternalId, filterMode, limit } = propsValue;
    if (!isNil(limit) && (!Number.isInteger(limit) || limit < 1)) {
      throw new Error(`Limit must be a whole number of 1 or more, or empty. It is ${limit}.`);
    }
    const query = propsValue.query ?? {};
    const fields = await tablesV2Client.listFields({ server, tableExternalId });
    const filters = filterMode === TablesV2FilterMode.ADVANCED
      ? parseAdvancedFilters({ json: query['filters'] })
      : tablesV2Records.convertConditionInputsToFilterGroup({ conditionInputs: readArray(query['conditions']), match: query['match'] });
    const fieldExternalIds = readArray(query['fieldExternalIds']).filter((id): id is string => typeof id === 'string');
    const records = await tablesV2Client.listRecords({
      server,
      tableExternalId,
      request: {
        ...(isNil(filters) ? {} : { filters }),
        ...spreadIfDefined('sort', tablesV2Records.convertSortInputsToSortKeys({ sortInputs: readArray(query['sort']) })),
        ...(fieldExternalIds.length === 0 ? {} : { fieldExternalIds }),
      },
      limit: isNil(limit) ? null : limit,
    });
    return records.map((record) => tablesV2Records.formatRecord({ record, fields }));
  },
});

function buildSimpleFilterProps({ fields }: { fields: TablesV2FieldWithOptions[] }): DynamicPropsValue {
  return {
    match: Property.StaticDropdown({
      displayName: 'Match',
      required: true,
      defaultValue: TableV2FilterGroupOperator.AND,
      options: {
        options: [
          { label: 'All conditions', value: TableV2FilterGroupOperator.AND },
          { label: 'Any condition', value: TableV2FilterGroupOperator.OR },
        ],
      },
    }),
    conditions: Property.Array({
      displayName: 'Conditions',
      description: 'Empty returns every record.',
      required: false,
      properties: {
        field: Property.StaticDropdown({ displayName: 'Field', required: true, options: tablesV2Props.buildFieldOptions({ fields }) }),
        operator: Property.StaticDropdown({ displayName: 'Operator', required: true, options: { options: OPERATOR_OPTIONS } }),
        value: Property.ShortText({
          displayName: 'Value',
          description: 'For is one of and is none of, give several values separated by commas.',
          required: false,
        }),
      },
    }),
  };
}

function buildAdvancedFilterProps(): DynamicPropsValue {
  return {
    filters: Property.Json({
      displayName: 'Filter',
      description: 'A group like {"operator": "and", "items": [{"fieldExternalId": "status", "operator": "eq", "value": "Open"}]}. Items can be conditions or more groups, up to 3 levels.',
      required: false,
    }),
  };
}

function buildSortAndFieldProps({ fields }: { fields: TablesV2FieldWithOptions[] }): DynamicPropsValue {
  return {
    sort: Property.Array({
      displayName: 'Sort',
      description: 'Up to 10 Fields. Empty keeps the order the records were added.',
      required: false,
      properties: {
        field: Property.StaticDropdown({ displayName: 'Field', required: true, options: tablesV2Props.buildFieldOptions({ fields }) }),
        order: Property.StaticDropdown({
          displayName: 'Order',
          required: true,
          defaultValue: TableV2SortOrder.ASC,
          options: { options: [{ label: 'Ascending', value: TableV2SortOrder.ASC }, { label: 'Descending', value: TableV2SortOrder.DESC }] },
        }),
      },
    }),
    fieldExternalIds: Property.StaticMultiSelectDropdown({
      displayName: 'Fields to Return',
      description: 'Empty returns every Field.',
      required: false,
      options: tablesV2Props.buildFieldOptions({ fields }),
    }),
  };
}

function parseAdvancedFilters({ json }: { json: unknown }): unknown {
  if (isNil(json) || (isObject(json) && Object.keys(json).length === 0)) {
    return undefined;
  }
  return json;
}

function readArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const OPERATOR_OPTIONS = [
  { label: 'Is', value: TableV2FilterOperator.EQ },
  { label: 'Is not', value: TableV2FilterOperator.NEQ },
  { label: 'Contains', value: TableV2FilterOperator.CO },
  { label: 'Does not contain', value: TableV2FilterOperator.NOT_CO },
  { label: 'Starts with', value: TableV2FilterOperator.STARTS_WITH },
  { label: 'Ends with', value: TableV2FilterOperator.ENDS_WITH },
  { label: 'Is one of', value: TableV2FilterOperator.ANY_OF },
  { label: 'Is none of', value: TableV2FilterOperator.NONE_OF },
  { label: 'Greater than', value: TableV2FilterOperator.GT },
  { label: 'Greater than or equal to', value: TableV2FilterOperator.GTE },
  { label: 'Less than', value: TableV2FilterOperator.LT },
  { label: 'Less than or equal to', value: TableV2FilterOperator.LTE },
  { label: 'Is empty', value: TableV2FilterOperator.NOT_EXISTS },
  { label: 'Is not empty', value: TableV2FilterOperator.EXISTS },
  { label: 'Is (match case)', value: TableV2FilterOperator.EQ_MATCH_CASE },
  { label: 'Is not (match case)', value: TableV2FilterOperator.NEQ_MATCH_CASE },
  { label: 'Contains (match case)', value: TableV2FilterOperator.CO_MATCH_CASE },
  { label: 'Does not contain (match case)', value: TableV2FilterOperator.NOT_CO_MATCH_CASE },
  { label: 'Starts with (match case)', value: TableV2FilterOperator.STARTS_WITH_MATCH_CASE },
  { label: 'Ends with (match case)', value: TableV2FilterOperator.ENDS_WITH_MATCH_CASE },
  { label: 'Is one of (match case)', value: TableV2FilterOperator.ANY_OF_MATCH_CASE },
  { label: 'Is none of (match case)', value: TableV2FilterOperator.NONE_OF_MATCH_CASE },
];
