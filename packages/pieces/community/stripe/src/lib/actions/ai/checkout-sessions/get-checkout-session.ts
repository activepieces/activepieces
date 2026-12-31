import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { checkoutSessionOutputSchema } from '../../../output-schemas';
export const stripeGetCheckoutSession = createAction({
  name: 'get_checkout_session',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Checkout Session (Agent)',
  description: 'Retrieve a Stripe Checkout Session by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Checkout Session by its ID (e.g., cs_...), including payment status, customer, and amounts. Use List Checkout Sessions to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    session_id: Property.ShortText({
      displayName: 'Session ID',
      description:
        'The Checkout Session ID (e.g., cs_...). Obtain it from List Checkout Sessions.',
      required: true,
    }),
  },
  outputSchema: checkoutSessionOutputSchema,
  async run(context) {
    const { session_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/checkout/sessions/${session_id}`,
    });
    return response;
  },
});
