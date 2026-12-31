import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { customerListOutputSchema } from '../../../output-schemas';
export const stripeListCustomers = createAction({
  name: 'list_customers',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'List Customers (Agent)',
  description: 'List Stripe customers, optionally filtered by email.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Pages through Stripe customers, newest first, optionally filtered by an exact email. Use to enumerate customers or resolve a customer ID; for query-language matching use Search Customers, or Get Customer when you have the cus_ ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Filter to customers with this exact email.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of customers to return (1-100, default 10).',
      required: false,
    }),
    starting_after: Property.ShortText({
      displayName: 'Starting After',
      description:
        'A customer ID; returns the page of results after this cursor for pagination.',
      required: false,
    }),
  },
  outputSchema: customerListOutputSchema,
  async run(context) {
    const { email, limit, starting_after } = context.propsValue;

    const queryParams: QueryParams = {};
    if (email) queryParams['email'] = email;
    if (limit) queryParams['limit'] = limit.toString();
    if (starting_after) queryParams['starting_after'] = starting_after;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/customers',
      query: queryParams,
    });

    return response;
  },
});
