import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { priceOutputSchema } from '../../../output-schemas';
export const stripeGetPrice = createAction({
  name: 'get_price',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Price (Agent)',
  description: 'Retrieve a Stripe price by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Stripe price by its price ID (e.g., price_...). Use List/Search Prices to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    price_id: Property.ShortText({
      displayName: 'Price ID',
      description:
        'The price ID (e.g., price_...). Obtain it from List/Search Prices.',
      required: true,
    }),
  },
  outputSchema: priceOutputSchema,
  async run(context) {
    const { price_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/prices/${price_id}`,
    });
    return response;
  },
});
