import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { invoiceSearchOutputSchema } from '../../../output-schemas';
export const stripeSearchInvoices = createAction({
  name: 'search_invoices',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'Search Invoices (Agent)',
  description: 'Search invoices with a Stripe search query.',
  audience: 'ai',
  aiMetadata: {
    description:
      "Searches invoices using the Stripe Search Query Language (e.g. \"status:'open' AND customer:'cus_...'\"). Use for ad-hoc filtered lookups; use List Invoices for simple paging or Get Invoice when you have the in_ ID. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: "A Stripe search query (e.g. total>1000 AND status:'paid').",
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: invoiceSearchOutputSchema,
  async run(context) {
    const { query, limit } = context.propsValue;

    const queryParams: QueryParams = { query };
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/invoices/search',
      query: queryParams,
    });

    return response;
  },
});
