import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { productOutputSchema } from '../../../output-schemas';
export const stripeGetProduct = createAction({
  name: 'get_product',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Product (Agent)',
  description: 'Retrieve a Stripe product by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Stripe product by its product ID (e.g., prod_...). Use List/Search Products to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    product_id: Property.ShortText({
      displayName: 'Product ID',
      description:
        'The product ID (e.g., prod_...). Obtain it from List/Search Products.',
      required: true,
    }),
  },
  outputSchema: productOutputSchema,
  async run(context) {
    const { product_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/products/${product_id}`,
    });
    return response;
  },
});
