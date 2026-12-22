import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const findAccountAction = createAction({
  auth: bexioAuth,
  name: 'find_account',
  classification: 'SEARCH',
  displayName: 'Find Account',
  description: 'Search for accounts using various criteria',
  audience: 'human',
  outputSchema: bexioOutputSchemas.accountArrayOutputSchema,
  aiMetadata: { description: 'Searches the Bexio chart of accounts by number, name, type, or account group with operators such as contains, equals, or comparison, with paging. Use to resolve an account to its id before booking a manual entry or assigning an account on a product/position. Read-only and idempotent.', idempotent: true },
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
              { label: 'Account Number', value: 'account_no' },
              { label: 'Account Name', value: 'name' },
              { label: 'Account Type', value: 'account_type' },
              { label: 'Account Group ID', value: 'fibu_account_group_id' },
            ],
          },
        }),
        value: Property.ShortText({
          displayName: 'Value',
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
            ],
          },
        }),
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
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit', 'offset'] },
  ],
  async run({ auth, propsValue }) {
    const client = new BexioClient(auth);
    const searchCriteria = propsValue['search_criteria'] as Array<Record<string, unknown>>;
    const limit = propsValue['limit'] as number | undefined;
    const offset = propsValue['offset'] as number | undefined;

    const searchBody = searchCriteria.map((criteria) => ({
      field: criteria['field'] as string,
      value: criteria['value'] as string,
      criteria: (criteria['criteria'] as string) || 'like',
    }));

    const queryParams: Record<string, string> = {};
    if (limit !== undefined) {
      queryParams['limit'] = limit.toString();
    }
    if (offset !== undefined) {
      queryParams['offset'] = offset.toString();
    }

    const response = await client.post<Array<{
      id: number;
      uuid: string;
      account_no: string;
      name: string;
      account_type: number;
      tax_id?: number;
      fibu_account_group_id?: number;
      is_active: boolean;
      is_locked: boolean;
    }>>('/2.0/accounts/search', searchBody, queryParams);

    return response;
  },
});
