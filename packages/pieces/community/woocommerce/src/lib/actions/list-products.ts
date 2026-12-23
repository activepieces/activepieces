import { createAction, Property } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';

import { wooAuth } from '../auth';
import { wooProps } from '../common/props';
import { listProductsOutputSchema } from '../output-schemas';

export const wooListProducts = createAction({
  name: 'List Products',
  classification: 'READ',
  displayName: 'List Products',
  description: 'List products with sorting and a result limit',
  audience: 'human',
  aiMetadata: {
    description:
      'Lists products in a WooCommerce store, optionally filtered by status or search text, sorted by date, title, price, popularity or rating, and limited to a maximum number of results. Use it to get the latest products without knowing their IDs, for example to pass recent products to an AI agent as context. Read-only and idempotent. Returns an array of full product records.',
    idempotent: true,
  },
  auth: wooAuth,
  outputSchema: listProductsOutputSchema,
  propertyGroups: [
    {
      key: 'filter',
      display: 'builder',
      label: 'Filter',
      icon: 'filter',
      props: ['status', 'search'],
    },
    {
      key: 'sort',
      display: 'builder',
      label: 'Sort',
      icon: 'sliders',
      props: ['orderby', 'order'],
    },
    { key: 'footer', display: 'footer', icon: 'sliders', props: ['per_page'] },
  ],
  props: {
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Only return products with this status. Leave empty for any status.',
      icon: 'tag',
      required: false,
      options: { options: wooProps.productStatusOptions },
    }),
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Text to match against product names and content.',
      icon: 'search',
      required: false,
    }),
    orderby: Property.StaticDropdown({
      displayName: 'Sort By',
      description: 'Field to sort by. Defaults to date.',
      required: false,
      defaultValue: 'date',
      options: {
        options: [
          { label: 'Date', value: 'date' },
          { label: 'ID', value: 'id' },
          { label: 'Title', value: 'title' },
          { label: 'Slug', value: 'slug' },
          { label: 'Price', value: 'price' },
          { label: 'Popularity', value: 'popularity' },
          { label: 'Rating', value: 'rating' },
        ],
      },
    }),
    order: Property.StaticDropdown({
      displayName: 'Sort Direction',
      description: 'Ascending or descending. Defaults to descending.',
      required: false,
      defaultValue: 'desc',
      options: {
        options: [
          { label: 'Descending', value: 'desc' },
          { label: 'Ascending', value: 'asc' },
        ],
      },
    }),
    per_page: Property.Number({
      displayName: 'Max Results',
      description: 'How many products to return, from 1 to 100.',
      required: false,
      defaultValue: 10,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
  },
  async run(configValue) {
    const trimmedBaseUrl = configValue.auth.props.baseUrl.replace(/\/$/, '');
    const { status, search, orderby, order, per_page } = configValue.propsValue;

    const n = Number(per_page ?? 10);
    const perPage = Number.isFinite(n)
      ? Math.min(100, Math.max(1, Math.trunc(n)))
      : 10;
    const queryParams: Record<string, string> = {
      per_page: String(perPage),
      orderby: orderby ?? 'date',
      order: order ?? 'desc',
    };
    if (status) {
      queryParams['status'] = status;
    }
    if (search) {
      queryParams['search'] = search;
    }

    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${trimmedBaseUrl}/wp-json/wc/v3/products`,
      authentication: {
        type: AuthenticationType.BASIC,
        username: configValue.auth.props.consumerKey,
        password: configValue.auth.props.consumerSecret,
      },
      queryParams,
    };

    const res = await httpClient.sendRequest(request);

    return res.body;
  },
});
