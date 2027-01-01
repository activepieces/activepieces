import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const findCoupon = createAction({
  name: 'find_coupon',
  classification: 'READ',
  auth: talkableAuth,
  displayName: 'Find coupon',
  description: 'Find coupon code',
  audience: 'both',
  aiMetadata: { description: 'Look up a Talkable coupon by its code and return its details. Use to verify a coupon exists or inspect its status/value. Read-only; the coupon code is required.', idempotent: true },
  props: {
    code: Property.ShortText({
      displayName: 'Coupon code',
      description: undefined,
      required: true,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.GET,
      path: ['coupons', context.propsValue.code],
      query: { site_slug: site },
    });
  },
});
