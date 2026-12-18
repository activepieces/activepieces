import { createAction, Property } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { lsRequest, pageParams, seg } from '../common/client';
import { storeOptions, orderOptions, productOptions, variantOptions } from '../common/props';
import { rawSchemas } from '../common/output-schemas';
export const listSubscriptions = createAction({
  name: 'list_subscriptions',
  classification: 'SEARCH',
  displayName: 'List Subscriptions',
  description: 'List subscriptions, filtered by store, plan, customer or status.',
  audience: 'human',
  auth: lemonSqueezyAuth,
  outputSchema: rawSchemas.subscriptions,
  propertyGroups: [{ key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['storeId', 'productId', 'variantId', 'orderId', 'orderItemId', 'userEmail', 'status'] }],
  props: {
    storeId: Property.Dropdown({
      displayName: 'Store',
      description: 'Leave empty to include every store your API key can see.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth'],
      options: async ({ auth }) => storeOptions({ auth }),
    }),
    orderId: Property.Dropdown({
      displayName: 'Order',
      description: 'Leave empty to include every order.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth', 'storeId'],
      options: async ({ auth, storeId }) => orderOptions({ auth, storeId }),
    }),
    orderItemId: Property.ShortText({
      displayName: 'Order Item ID',
      description: 'Numeric ID of one line of an order.',
      placeholder: '123456',
      required: false,
    }),
    productId: Property.Dropdown({
      displayName: 'Product',
      description: 'Leave empty to include every product.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth', 'storeId'],
      options: async ({ auth, storeId }) => productOptions({ auth, storeId }),
    }),
    variantId: Property.Dropdown({
      displayName: 'Variant',
      description: 'Leave empty to include every variant.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth', 'productId'],
      options: async ({ auth, productId }) => variantOptions({ auth, productId }),
    }),
    userEmail: Property.ShortText({
      displayName: 'Customer Email',
      width: 'half',
      placeholder: 'jane@example.com',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      width: 'half',
      required: false,
      options: {
        options: [
          { label: 'All', value: '' },
          { label: 'On Trial', value: 'on_trial' },
          { label: 'Active', value: 'active' },
          { label: 'Paused', value: 'paused' },
          { label: 'Past Due', value: 'past_due' },
          { label: 'Unpaid', value: 'unpaid' },
          { label: 'Cancelled', value: 'cancelled' },
          { label: 'Expired', value: 'expired' },
        ],
      },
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
      description: 'How many subscriptions to return, from 1 to 100.',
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
    if (propsValue.orderId) queryParams['filter[order_id]'] = propsValue.orderId;
    if (propsValue.orderItemId) queryParams['filter[order_item_id]'] = seg({ value: propsValue.orderItemId, label: 'Order Item ID' });
    if (propsValue.productId) queryParams['filter[product_id]'] = propsValue.productId;
    if (propsValue.variantId) queryParams['filter[variant_id]'] = propsValue.variantId;
    if (propsValue.userEmail) queryParams['filter[user_email]'] = propsValue.userEmail;
    if (propsValue.status) queryParams['filter[status]'] = propsValue.status;
    Object.assign(queryParams, pageParams(propsValue));

    const response = await lsRequest({
      apiKey: auth.secret_text,
      method: 'GET',
      path: '/subscriptions',
      query: queryParams,
    });

    return response.body;
  },
});
