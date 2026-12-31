import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { chargeSearchOutputSchema } from '../../../output-schemas';
export const stripeSearchCharges = createAction({
  name: 'search_charges',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'Search Charges (Agent)',
  description: 'Search charges with a Stripe search query.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Searches charges using the Stripe Search Query Language (e.g. "status:\'succeeded\' AND amount>1000"). Use for ad-hoc filtered lookups; use List Charges for simple paging or Retrieve Charge when you have the ch_ ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: "A Stripe search query (e.g. metadata['order_id']:'6735').",
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: chargeSearchOutputSchema,
  async run(context) {
    const { query, limit } = context.propsValue;

    const queryParams: QueryParams = { query };
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/charges/search',
      query: queryParams,
    });

    return response;
  },
});
