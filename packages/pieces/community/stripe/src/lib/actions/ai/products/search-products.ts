import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { productSearchOutputSchema } from '../../../output-schemas';
export const stripeSearchProducts = createAction({
  name: 'search_products',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'Search Products (Agent)',
  description: 'Search products with a Stripe search query.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Searches products using the Stripe Search Query Language (e.g. \"active:'true' AND name~'shirt'\"). Use for name/metadata matching; use List Products for simple paging or Get Product when you have the prod_ ID. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: "A Stripe search query (e.g. name~'shirt').",
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: productSearchOutputSchema,
  async run(context) {
    const { query, limit } = context.propsValue;

    const queryParams: QueryParams = { query };
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/products/search',
      query: queryParams,
    });

    return response;
  },
});
