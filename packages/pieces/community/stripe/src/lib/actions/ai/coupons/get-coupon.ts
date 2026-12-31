import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { couponOutputSchema } from '../../../output-schemas';
export const stripeGetCoupon = createAction({
  name: 'get_coupon',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Coupon (Agent)',
  description: 'Retrieve a coupon by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single coupon by its ID. Use List Coupons to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    coupon_id: Property.ShortText({
      displayName: 'Coupon ID',
      description: 'The coupon ID. Obtain it from List Coupons.',
      required: true,
    }),
  },
  outputSchema: couponOutputSchema,
  async run(context) {
    const { coupon_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/coupons/${coupon_id}`,
    });
    return response;
  },
});
