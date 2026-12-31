import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { HttpMethod } from '@activepieces/pieces-common';
import { zooSubscription } from '../../common/zoo-subscription';

export const updateUserSubscriptionAction = createAction({
  name: 'update_user_subscription',
  classification: 'WRITE',
  displayName: 'Update User Subscription',
  description: 'Update the subscription for your user account',
  audience: 'both',
  aiMetadata: { description: 'Change the subscription plan on the authenticated user\'s own Zoo account by setting it to the given plan slug (free, plus or pro). Use for the individual user, not the organization (use the org subscription action for that). Not idempotent: each call writes the plan and may trigger billing changes. Optional billingPeriod: monthly or yearly; empty leaves the period to Zoo. Fails when the payment needs an extra card check, is declined or is canceled; the plan then has not changed, so finish it in the Zoo account instead of retrying.', idempotent: false },
  auth: zooAuth,
  // category: 'Payments',
  props: {
    planId: Property.ShortText({
      displayName: 'Plan',
      placeholder: 'pro',
      required: true,
      description: "Zoo's short name for the plan: free, plus or pro.",
    }),
    billingPeriod: zooSubscription.billingPeriod,
  },
  async run({ auth, propsValue }) {
    return zooSubscription.change({
      token: auth.secret_text,
      method: HttpMethod.PUT,
      path: '/user/payment/subscriptions',
      plan: propsValue.planId,
      billingPeriod: propsValue.billingPeriod,
    });
  },
});
