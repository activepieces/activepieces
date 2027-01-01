import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const getLoyaltyRedeemActions = createAction({
  name: 'get_loyalty_redeem_actions',
  classification: 'SEARCH',
  auth: talkableAuth,
  displayName: 'Get loyalty actions',
  description: 'Get the newest 50 reward redemptions of a loyalty member',
  audience: 'both',
  aiMetadata: { description: 'List the newest 50 past reward redemptions of a Talkable loyalty member, identified by their email. Use to see which rewards a customer already redeemed, with the points spent and the coupon. It does not list the rewards that are available to redeem. Read-only; the person\'s email is required.', idempotent: true },
  props: {
    person_email: Property.ShortText({
      displayName: 'Person email',
      description: undefined,
      required: true,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.GET,
      path: ['loyalty', 'members', context.propsValue.person_email, 'redeem_actions'],
      query: { site_slug: site },
    });
  },
});
