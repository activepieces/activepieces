import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { HttpMethod } from '@activepieces/pieces-common';
import { zooSubscription } from '../../common/zoo-subscription';

export const createUserSubscriptionAction = createAction({
  name: 'create_user_subscription',
  classification: 'WRITE',
  displayName: 'Create User Subscription',
  description: 'Create a new subscription for your user account',
  audience: 'both',
  aiMetadata: { description: 'Start a new subscription on the authenticated user account for a given plan slug (free, plus or pro). Use for the individual user; this creates a billable subscription, so calling again may create duplicate subscriptions. Check Get User Subscription first to avoid re-subscribing. Optional billingPeriod: monthly or yearly; empty leaves the period to Zoo. Fails when the payment needs an extra card check, is declined or is canceled; the plan then has not changed, so finish it in the Zoo account instead of retrying.', idempotent: false },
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
      method: HttpMethod.POST,
      path: '/user/payment/subscriptions',
      plan: propsValue.planId,
      billingPeriod: propsValue.billingPeriod,
    });
  },
});
