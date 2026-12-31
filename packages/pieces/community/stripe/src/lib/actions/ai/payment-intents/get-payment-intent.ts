import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { paymentIntentOutputSchema } from '../../../output-schemas';
export const stripeGetPaymentIntent = createAction({
  name: 'get_payment_intent',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Payment Intent (Agent)',
  description: 'Retrieve a payment by its PaymentIntent ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single payment by its PaymentIntent ID (e.g., pi_...). Use when you have the exact ID and need the current status, amount, or associated charge; use List/Search Payment Intents to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    payment_intent_id: Property.ShortText({
      displayName: 'Payment Intent ID',
      description:
        'The PaymentIntent ID (e.g., pi_...). Obtain it from List Payment Intents or Search Payment Intents.',
      required: true,
    }),
  },
  outputSchema: paymentIntentOutputSchema,
  async run(context) {
    const { payment_intent_id } = context.propsValue;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/payment_intents/${payment_intent_id}`,
    });

    return response;
  },
});
