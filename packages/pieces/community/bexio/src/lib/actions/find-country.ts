import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const findCountryAction = createAction({
  auth: bexioAuth,
  name: 'find_country',
  classification: 'SEARCH',
  displayName: 'Find Country',
  description: 'Search for countries using various criteria',
  audience: 'human',
  outputSchema: bexioOutputSchemas.countryArrayOutputSchema,
  aiMetadata: { description: 'Searches the Bexio country list by name or short code with operators such as contains or equals. Use to resolve a country to its id before setting country_id on a contact or other record. Read-only and idempotent.', idempotent: true },
  props: {
    search_criteria: Property.Array({
      displayName: 'Filters',
      description: 'Every row must match.',
      required: true,
      properties: {
        field: Property.StaticDropdown({
          displayName: 'Field',
          required: true,
          options: {
            disabled: false,
            options: [
              { label: 'Country Name', value: 'name' },
              { label: 'Country Code', value: 'name_short' },
            ],
          },
        }),
        value: Property.ShortText({
          displayName: 'Value',
          description: 'For Is One Of, separate values with commas.',
          required: true,
        }),
        criteria: Property.StaticDropdown({
          displayName: 'Operator',
          required: false,
          defaultValue: 'like',
          options: {
            disabled: false,
            options: [
              { label: 'Contains', value: 'like' },
              { label: 'Equals', value: '=' },
              { label: 'Not Equal', value: '!=' },
              { label: 'Greater Than', value: '>' },
              { label: 'Greater or Equal', value: '>=' },
              { label: 'Less Than', value: '<' },
              { label: 'Less or Equal', value: '<=' },
              { label: 'Does Not Contain', value: 'not_like' },
              { label: 'Is Empty', value: 'is_null' },
              { label: 'Is Not Empty', value: 'not_null' },
              { label: 'Is One Of', value: 'in' },
              { label: 'Is Not One Of', value: 'not_in' },
            ],
          },
        }),
      },
    }),
    order_by: Property.StaticDropdown({
      displayName: 'Sort By',
      required: false,
      defaultValue: 'id',
      options: {
        disabled: false,
        options: [
          { label: 'ID', value: 'id' },
          { label: 'Country Name', value: 'name' },
          { label: 'Country Code', value: 'name_short' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Max Results',
      required: false,
      defaultValue: 500,
      display: 'stepper',
      min: 1,
      max: 2000,
      step: 1,
    }),
    offset: Property.Number({
      displayName: 'Skip',
      description: 'Number of results to skip.',
      required: false,
      defaultValue: 0,
    }),
  },
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search_criteria'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['order_by', 'limit', 'offset'] },
  ],
  async run({ auth, propsValue }) {
    const client = new BexioClient(auth);
    const searchCriteria = propsValue['search_criteria'] as Array<Record<string, unknown>>;
    const orderBy = propsValue['order_by'] as string | undefined;
    const limit = propsValue['limit'] as number | undefined;
    const offset = propsValue['offset'] as number | undefined;

    const searchBody = searchCriteria.map((criteria) => {
      const operator = typeof criteria['criteria'] === 'string' && criteria['criteria'] !== '' ? criteria['criteria'] : 'like';
      return {
        field: typeof criteria['field'] === 'string' ? criteria['field'] : '',
        value: searchValueOf({ value: criteria['value'], operator }),
        criteria: operator,
      };
    });

    const queryParams: Record<string, string> = {};
    if (orderBy) {
      queryParams['order_by'] = orderBy;
    }
    if (limit !== undefined) {
      queryParams['limit'] = limit.toString();
    }
    if (offset !== undefined) {
      queryParams['offset'] = offset.toString();
    }

    const response = await client.post<Array<{
      id: number;
      name: string;
      name_short: string;
      iso3166_alpha2: string;
    }>>('/2.0/country/search', searchBody, queryParams);

    return response;
  },
});

const MULTI_VALUE_OPERATORS = ['in', 'not_in'];

function searchValueOf({ value, operator }: { value: unknown; operator: string }): unknown {
  if (!MULTI_VALUE_OPERATORS.includes(operator)) {
    return value;
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
  }
  if (typeof value === 'number') {
    return [String(value)];
  }
  return value;
}
