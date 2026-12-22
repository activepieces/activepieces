import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const findCompanyAction = createAction({
  auth: bexioAuth,
  name: 'find_company',
  classification: 'SEARCH',
  displayName: 'Find Company',
  description: 'Search for company contacts using various criteria',
  audience: 'human',
  outputSchema: bexioOutputSchemas.contactArrayOutputSchema,
  aiMetadata: { description: 'Searches Bexio contacts for companies, matching one or more field criteria (name, number, email, city, country, etc.) with operators such as contains, equals, or comparison; results are automatically filtered to company-type contacts. Use to locate a company before referencing or updating it; pick Find Country/Find Product/Find Account for those object types. Read-only and idempotent.', idempotent: true },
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
              { label: 'Company Name', value: 'name_1' },
              { label: 'Company Addition', value: 'name_2' },
              { label: 'Contact Number', value: 'nr' },
              { label: 'Address', value: 'address' },
              { label: 'Email', value: 'mail' },
              { label: 'Secondary Email', value: 'mail_second' },
              { label: 'Postcode', value: 'postcode' },
              { label: 'City', value: 'city' },
              { label: 'Country ID', value: 'country_id' },
              { label: 'Contact Group IDs', value: 'contact_group_ids' },
              { label: 'Contact Type ID', value: 'contact_type_id' },
              { label: 'Updated At', value: 'updated_at' },
              { label: 'User ID', value: 'user_id' },
              { label: 'Phone', value: 'phone_fixed' },
              { label: 'Mobile Phone', value: 'phone_mobile' },
              { label: 'Fax', value: 'fax' },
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
          { label: 'Contact Number', value: 'nr' },
          { label: 'Company Name', value: 'name_1' },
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
    show_archived: Property.Checkbox({
      displayName: 'Archived Only',
      description: 'Return only archived contacts.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search_criteria'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['order_by', 'limit', 'offset', 'show_archived'] },
  ],
  async run({ auth, propsValue }) {
    const client = new BexioClient(auth);
    const searchCriteria = propsValue['search_criteria'] as Array<Record<string, unknown>>;
    const orderBy = propsValue['order_by'] as string | undefined;
    const limit = propsValue['limit'] as number | undefined;
    const offset = propsValue['offset'] as number | undefined;
    const showArchived = propsValue['show_archived'] as boolean | undefined;

    const searchBody = searchCriteria.map((criteria) => {
      const operator = typeof criteria['criteria'] === 'string' && criteria['criteria'] !== '' ? criteria['criteria'] : 'like';
      return {
        field: typeof criteria['field'] === 'string' ? criteria['field'] : '',
        value: searchValueOf({ value: criteria['value'], operator }),
        criteria: operator,
      };
    });

    // Add contact_type_id filter to only return companies if not already specified
    const hasContactTypeFilter = searchCriteria.some(
      (criteria) => (criteria['field'] as string) === 'contact_type_id'
    );
    if (!hasContactTypeFilter) {
      searchBody.push({
        field: 'contact_type_id',
        value: '1',
        criteria: '=',
      });
    }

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
    if (showArchived !== undefined) {
      queryParams['show_archived'] = showArchived.toString();
    }

    const response = await client.post<Array<{
      id: number;
      nr: string | null;
      contact_type_id: number;
      name_1: string;
      name_2: string | null;
      salutation_id: number | null;
      salutation_form: number | null;
      title_id: number | null;
      birthday: string | null;
      address: string | null;
      street_name: string | null;
      house_number: string | null;
      address_addition: string | null;
      postcode: string | null;
      city: string | null;
      country_id: number | null;
      mail: string | null;
      mail_second: string | null;
      phone_fixed: string | null;
      phone_fixed_second: string | null;
      phone_mobile: string | null;
      fax: string | null;
      url: string | null;
      skype_name: string | null;
      remarks: string | null;
      language_id: number | null;
      is_lead: boolean;
      contact_group_ids: string | null;
      contact_branch_ids: string | null;
      user_id: number;
      owner_id: number;
      updated_at: string;
    }>>('/2.0/contact/search', searchBody, queryParams);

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
