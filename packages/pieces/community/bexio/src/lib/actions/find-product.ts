import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const findProductAction = createAction({
  auth: bexioAuth,
  name: 'find_product',
  classification: 'SEARCH',
  displayName: 'Find Product',
  description: 'Search for products by name or code',
  audience: 'human',
  outputSchema: bexioOutputSchemas.itemArrayOutputSchema,
  aiMetadata: { description: 'Searches Bexio products/articles by internal name or internal code with operators such as contains or equals, with ordering and paging. Use to resolve a product to its id before referencing it on an invoice/order position or before Update Product. Read-only and idempotent.', idempotent: true },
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
              { label: 'Internal Name', value: 'intern_name' },
              { label: 'Internal Code', value: 'intern_code' },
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
          { label: 'Internal Name', value: 'intern_name' },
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
      user_id: number;
      article_type_id: number;
      contact_id: number | null;
      deliverer_code: string | null;
      deliverer_name: string | null;
      deliverer_description: string | null;
      intern_code: string;
      intern_name: string;
      intern_description: string | null;
      purchase_price: string | null;
      sale_price: string | null;
      purchase_total: number | null;
      sale_total: number | null;
      currency_id: number | null;
      tax_income_id: number | null;
      tax_id: number | null;
      tax_expense_id: number | null;
      unit_id: number | null;
      is_stock: boolean;
      stock_id: number | null;
      stock_place_id: number | null;
      stock_nr: number;
      stock_min_nr: number;
      stock_reserved_nr: number;
      stock_available_nr: number;
      stock_picked_nr: number;
      stock_disposed_nr: number;
      stock_ordered_nr: number;
      width: number | null;
      height: number | null;
      weight: number | null;
      volume: number | null;
      html_text: string | null;
      remarks: string | null;
      delivery_price: number | null;
      article_group_id: number | null;
      account_id: number | null;
      expense_account_id: number | null;
    }>>('/2.0/article/search', searchBody, queryParams);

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
