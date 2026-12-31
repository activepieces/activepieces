import { stripeProps } from '../common/props';
import { stripeClient } from '../common/client';
import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../auth';

import { paymentIntentOutputSchema } from '../output-schemas';
export const stripeRetrievePaymentIntent = createAction({
  name: 'retrieve_payment_intent',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Retrieve Payment',
  description: 'Get the details of a successful payment.',
  audience: 'human',
  aiMetadata: {
    description:
      "Fetches the full details of a single payment by its PaymentIntent ID (e.g., pi_...). Use when you have the exact ID and need the payment's current status, amount, or associated charge. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    payment_intent_id: stripeProps.paymentIntent({ required: true }),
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
