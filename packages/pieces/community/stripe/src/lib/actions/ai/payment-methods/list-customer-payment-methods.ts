import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { paymentMethodListOutputSchema } from '../../../output-schemas';
export const stripeListCustomerPaymentMethods = createAction({
  name: 'list_customer_payment_methods',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'List Customer Payment Methods (Agent)',
  description: "List a customer's attached payment methods.",
  audience: 'ai',
  aiMetadata: {
    description:
      "Pages through the PaymentMethods attached to a customer, returning the pm_ IDs you can charge off-session. Use to find a customer's saved card before creating a payment. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description:
        'The customer ID (e.g., cus_...). Obtain it from Search/List Customers.',
      required: true,
    }),
    type: Property.ShortText({
      displayName: 'Type',
      description: 'Filter by PaymentMethod type (e.g., card).',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: paymentMethodListOutputSchema,
  async run(context) {
    const { customer_id, type, limit } = context.propsValue;

    const queryParams: QueryParams = {};
    if (type) queryParams['type'] = type;
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/customers/${customer_id}/payment_methods`,
      query: queryParams,
    });

    return response;
  },
});
