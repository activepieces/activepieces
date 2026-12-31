import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { refundListOutputSchema } from '../../../output-schemas';
export const stripeListRefunds = createAction({
  name: 'list_refunds',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'List Refunds (Agent)',
  description: 'List Stripe refunds.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Pages through refunds, newest first, optionally filtered by PaymentIntent or charge. Use to enumerate refunds for a payment or resolve a refund ID; use Get Refund when you have the re_ ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    payment_intent: Property.ShortText({
      displayName: 'Payment Intent ID',
      description: 'Filter to refunds for this PaymentIntent (pi_...).',
      required: false,
    }),
    charge: Property.ShortText({
      displayName: 'Charge ID',
      description: 'Filter to refunds for this charge (ch_...).',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: refundListOutputSchema,
  async run(context) {
    const { payment_intent, charge, limit } = context.propsValue;

    const queryParams: QueryParams = {};
    if (payment_intent) queryParams['payment_intent'] = payment_intent;
    if (charge) queryParams['charge'] = charge;
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/refunds',
      query: queryParams,
    });

    return response;
  },
});
