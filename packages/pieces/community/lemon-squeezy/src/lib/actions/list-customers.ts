import { createAction, Property } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { lsRequest, pageParams } from '../common/client';
import { storeOptions } from '../common/props';
import { rawSchemas } from '../common/output-schemas';
export const listCustomers = createAction({
  name: 'list_customers',
  classification: 'SEARCH',
  displayName: 'List Customers',
  description: 'List customers, filtered by store or email.',
  audience: 'both',
  aiMetadata: { description: 'List customers from Lemon Squeezy, optionally narrowed by store (empty store spans all stores) and email address, with page-based pagination. Use to look up a customer by email or enumerate the customer base. Read-only and idempotent.', idempotent: true },
  auth: lemonSqueezyAuth,
  outputSchema: rawSchemas.customers,
  propertyGroups: [{ key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['storeId', 'email'] }],
  props: {
    storeId: Property.Dropdown({
      displayName: 'Store',
      description: 'Leave empty to include every store your API key can see.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth'],
      options: async ({ auth }) => storeOptions({ auth }),
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Only the customer with this email address.',
      placeholder: 'jane@example.com',
      required: false,
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Page of results to return, starting at 1.',
      required: false,
      advanced: true,
      defaultValue: 1,
    }),
    perPage: Property.Number({
      displayName: 'Per Page',
      description: 'How many customers to return, from 1 to 100.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
      defaultValue: 10,
    }),
  },
  async run(context) {
    const { auth, propsValue } = context;

    const queryParams: Record<string, string> = {};

    if (propsValue.storeId) queryParams['filter[store_id]'] = propsValue.storeId;
    if (propsValue.email) queryParams['filter[email]'] = propsValue.email;
    Object.assign(queryParams, pageParams(propsValue));

    const response = await lsRequest({
      apiKey: auth.secret_text,
      method: 'GET',
      path: '/customers',
      query: queryParams,
    });

    return response.body;
  },
});
