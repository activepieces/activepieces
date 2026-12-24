import { createAction, DynamicPropsValue, PieceAuth, Property } from '@activepieces/pieces-framework';
import { tablesCommon } from '../common';
import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { Field, FieldType, Filter, FilterOperator, ListRecordsRequest, PopulatedRecord, SeekPage } from '@activepieces/pieces-framework';
import qs from 'qs';
import { findRecordsActionOutputSchema } from '../output-schemas';
type FieldInfo = {
  id: string;
  type: FieldType;
  name: string;
};

export const findRecords = createAction({
  audience: 'both',
  name: 'tables-find-records',
  classification: 'SEARCH',
  displayName: 'Find Records',
  description: 'Find records in a table with filters.',
  aiMetadata: { description: 'Queries rows in an Activepieces Table, optionally narrowing them with a list of column/operator/value filter conditions and an optional row limit. This is the main way to read or search a table and to resolve the record IDs needed by Get Record, Update Record, or Delete Record(s); use Get Record when the record ID is already known. Requires the table ID; with no filters it returns every row, and filter values are type-checked against the column, so number and date columns reject unparseable values, number values are sent in canonical form (5.50 becomes 5.5), and a filter on a column that no longer exists fails; on date and date & time columns the gt/gte/lt/lte operators compare chronologically while eq/neq compare the stored text exactly; read-only and idempotent.', idempotent: true },
  auth: PieceAuth.None(),
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Search in',
      icon: 'file',
      props: ['table_id'],
    },
    {
      key: 'conditions',
      display: 'section',
      label: 'Conditions',
      icon: 'filter',
      props: ['filters'],
    },
  ],
  props: {
    table_id: tablesCommon.table_id,
    filters: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Filters',
      description: 'All conditions must match. Empty returns every record.',
      required: false,
      refreshers: ['table_id'],
      props: async (propsValue, context): Promise<DynamicPropsValue> => {
        const table_id = propsValue['table_id'];
        if (typeof table_id !== 'string' || table_id.trim().length === 0) {
          throw new Error('Select a table to load its fields.');
        }

        const convertedTableId = await tablesCommon.convertTableExternalIdToId(table_id, context);
        const fields = await tablesCommon.getTableFields({
          tableId: convertedTableId,
          context,
        });
 
        return {
          filters: Property.Array({
            displayName: 'Filters',
            description: 'All conditions must match. Empty returns every record.',
            required: false,
            properties: {
              field: Property.StaticDropdown({
                displayName: 'Field',
                description: 'The column to filter on (column name).',
                required: true,
                options: {
                  options: fields.map((field) => ({
                    label: field.name,
                    value: { id: field.externalId, type: field.type, name: field.name } as FieldInfo,
                  })),
                },
              }),
              operator: Property.StaticDropdown({
                displayName: 'Operator',
                description: 'One of: eq, neq, gt, gte, lt, lte, co (contains), exists, not_exists.',
                required: true,
                options: {
                  options: [
                    { label: 'Equals', value: FilterOperator.EQ },
                    { label: 'Not equals', value: FilterOperator.NEQ },
                    { label: 'Greater than', value: FilterOperator.GT },
                    { label: 'Greater than or equal', value: FilterOperator.GTE },
                    { label: 'Less than', value: FilterOperator.LT },
                    { label: 'Less than or equal', value: FilterOperator.LTE },
                    { label: 'Contains', value: FilterOperator.CO },
                    { label: 'Exists', value: FilterOperator.EXISTS },
                    { label: 'Does not exist', value: FilterOperator.NOT_EXISTS },
                  ],
                },
              }),
              value: Property.ShortText({
                displayName: 'Value',
                description: 'Ignored for Exists and Does not exist.',
                required: false,
              }),
            },
          }),
        };
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum records to return. Empty returns all records.',
      required: false,
      advanced: true,
    }),
  },
  outputSchema: findRecordsActionOutputSchema,
  async run(context) {
    const { table_id: tableExternalId, limit, filters } = context.propsValue;
    const tableId = await tablesCommon.convertTableExternalIdToId(tableExternalId, context);
    const tableFields = await tablesCommon.getTableFields({ tableId, context });
    const rawFilters: { field: unknown; operator: unknown; value: unknown }[] = filters?.['filters'] ?? [];
    const filtersArray = rawFilters.map((filter) => ({
      field: resolveFilterField({ field: filter.field, tableFields }),
      operator: resolveFilterOperator(filter.operator),
      value: filter.value,
    }));

    const parsedFilters: Filter[] = filtersArray.map((filter) => {
      const fieldId = filter.field.fieldId;
      if (filter.operator === FilterOperator.EXISTS || filter.operator === FilterOperator.NOT_EXISTS) {
        return {
          fieldId,
          operator: filter.operator,
        };
      }
      return {
        fieldId,
        operator: filter.operator,
        value: parseFilterValue({ field: filter.field, operator: filter.operator, value: filter.value }),
      };
    });

    const request: ListRecordsRequest = {
      tableId,
      limit: limit ?? 999999999,
      cursor: undefined,
      filters: parsedFilters,
    };


    const response = await httpClient.sendRequest<SeekPage<PopulatedRecord>>({
      method: HttpMethod.GET,
      url: `${context.server.apiUrl}v1/records?${qs.stringify(request)}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.server.token,
      },
      retries: 5,
    });

    return response.body.data.map(tablesCommon.formatRecord);
  },
});

const OPERATOR_ALIASES: Record<string, FilterOperator> = {
  eq: FilterOperator.EQ,
  equals: FilterOperator.EQ,
  neq: FilterOperator.NEQ,
  notequals: FilterOperator.NEQ,
  gt: FilterOperator.GT,
  greaterthan: FilterOperator.GT,
  gte: FilterOperator.GTE,
  greaterthanorequal: FilterOperator.GTE,
  lt: FilterOperator.LT,
  lessthan: FilterOperator.LT,
  lte: FilterOperator.LTE,
  lessthanorequal: FilterOperator.LTE,
  co: FilterOperator.CO,
  contains: FilterOperator.CO,
  exists: FilterOperator.EXISTS,
  notexists: FilterOperator.NOT_EXISTS,
  doesnotexist: FilterOperator.NOT_EXISTS,
};

function resolveFilterOperator(operator: unknown): FilterOperator {
  const key = typeof operator === 'string' ? operator.toLowerCase().replace(/[^a-z]/g, '') : '';
  const resolved = OPERATOR_ALIASES[key];
  if (!resolved) {
    throw new Error(`Unknown filter operator "${String(operator)}". Use one of: ${Object.values(FilterOperator).join(', ')}.`);
  }
  return resolved;
}

function resolveFilterField({ field, tableFields }: { field: unknown; tableFields: Field[] }): FieldInfo & { fieldId: string } {
  const columns = tableFields.map((f) => f.name).join(', ');
  if (typeof field === 'object' && field !== null && 'id' in field && typeof field.id === 'string') {
    const id = field.id;
    const match = tableFields.find((f) => f.externalId === id);
    if (match) {
      return { id: match.externalId, type: match.type, name: match.name, fieldId: match.id };
    }
    const name = 'name' in field && typeof field.name === 'string' ? field.name : id;
    if (tableFields.some((f) => f.name === name)) {
      throw new Error(`Filter column ${JSON.stringify(name)} was deleted and recreated, so the saved filter points to the old column. Reselect ${JSON.stringify(name)} in the filter. Current columns: ${columns}.`);
    }
    throw new Error(`Filter column ${JSON.stringify(name)} no longer exists in this table. Reselect it. Current columns: ${columns}.`);
  }
  if (typeof field === 'string') {
    const wanted = field.trim();
    const match =
      tableFields.find((f) => f.externalId === wanted) ??
      tableFields.find((f) => f.name === wanted) ??
      tableFields.find((f) => f.name.toLowerCase() === wanted.toLowerCase());
    if (match) {
      return { id: match.externalId, type: match.type, name: match.name, fieldId: match.id };
    }
  }
  throw new Error(`Unknown filter field ${JSON.stringify(field)}. Use a column name: ${columns}.`);
}

function parseFilterValue({ field, operator, value }: { field: FieldInfo; operator: FilterOperator; value: unknown }): string {
  if (operator !== FilterOperator.CO) {
    switch (field.type) {
      case FieldType.NUMBER:
        return tablesCommon.normaliseNumber({ value, fieldName: field.name });
      case FieldType.DATE:
      case FieldType.DATETIME:
        return tablesCommon.normaliseDate({ value, fieldName: field.name });
      default:
        break;
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value !== 'string') {
    throw new Error(`Filter value for field "${field.name}" must be text.`);
  }
  return value;
}
