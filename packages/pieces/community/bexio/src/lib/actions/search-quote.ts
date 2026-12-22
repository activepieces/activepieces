import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const searchQuoteAction = createAction({
  auth: bexioAuth,
  name: 'search_quote',
  classification: 'SEARCH',
  displayName: 'Search Quote',
  description: 'Search for quotes using various criteria',
  audience: 'human',
  outputSchema: bexioOutputSchemas.quoteArrayOutputSchema,
  aiMetadata: { description: 'Searches Bexio quotes (offers) by one or more field criteria (document number, contact, status, totals, dates, valid-until, etc.) with operators such as contains, equals, or comparison, with ordering and paging. Use to locate quotes before referencing or following up on them; pick Search Invoice or Search Order for those document types. Read-only and idempotent.', idempotent: true },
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
              { label: 'ID', value: 'id' },
              { label: 'Status ID', value: 'kb_item_status_id' },
              { label: 'Document Number', value: 'document_nr' },
              { label: 'Title', value: 'title' },
              { label: 'Contact ID', value: 'contact_id' },
              { label: 'Sub Contact ID', value: 'contact_sub_id' },
              { label: 'User ID', value: 'user_id' },
              { label: 'Currency ID', value: 'currency_id' },
              { label: 'Total Gross', value: 'total_gross' },
              { label: 'Total Net', value: 'total_net' },
              { label: 'Total', value: 'total' },
              { label: 'Valid From', value: 'is_valid_from' },
              { label: 'Valid To', value: 'is_valid_to' },
              { label: 'Valid Until', value: 'is_valid_until' },
              { label: 'Updated At', value: 'updated_at' },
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
          { label: 'Total', value: 'total' },
          { label: 'Total Net', value: 'total_net' },
          { label: 'Total Gross', value: 'total_gross' },
          { label: 'Updated At', value: 'updated_at' },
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
      document_nr: string;
      title: string | null;
      contact_id: number | null;
      contact_sub_id: number | null;
      user_id: number;
      project_id: number | null;
      language_id: number;
      bank_account_id: number;
      currency_id: number;
      payment_type_id: number;
      total_gross: string;
      total_net: string;
      total_taxes: string;
      total: string;
      kb_item_status_id: number;
      is_valid_from: string;
      is_valid_until: string | null;
      updated_at: string;
    }>>('/2.0/kb_offer/search', searchBody, queryParams);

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
