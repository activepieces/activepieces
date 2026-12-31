import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { couponListOutputSchema } from '../../../output-schemas';
export const stripeListCoupons = createAction({
  name: 'list_coupons',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'List Coupons (Agent)',
  description: 'List Stripe coupons.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Pages through coupons, newest first. Use to enumerate coupons or resolve a coupon ID; use Get Coupon when you have the ID. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: couponListOutputSchema,
  async run(context) {
    const { limit } = context.propsValue;

    const queryParams: QueryParams = {};
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/coupons',
      query: queryParams,
    });

    return response;
  },
});
