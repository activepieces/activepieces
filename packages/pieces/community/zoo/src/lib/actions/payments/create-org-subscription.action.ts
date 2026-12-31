import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { HttpMethod } from '@activepieces/pieces-common';
import { zooSubscription } from '../../common/zoo-subscription';

export const createOrgSubscriptionAction = createAction({
  name: 'create_org_subscription',
  classification: 'WRITE',
  displayName: 'Create Organization Subscription',
  description: 'Create a new subscription for your organization',
  audience: 'both',
  aiMetadata: { description: 'Start a new billing subscription for the organization using the given plan slug (team or enterprise). Use when the org has no subscription yet; to change an existing one use the org subscription update action instead. Not idempotent: calling it creates a subscription and may initiate billing. Optional billingPeriod: monthly or yearly; empty leaves the period to Zoo. Fails when the payment needs an extra card check, is declined or is canceled; the plan then has not changed, so finish it in the Zoo account instead of retrying.', idempotent: false },
  auth: zooAuth,
  // category: 'Payments',
  props: {
    planId: Property.ShortText({
      displayName: 'Plan',
      placeholder: 'team',
      required: true,
      description: "Zoo's short name for the plan: team or enterprise.",
    }),
    billingPeriod: zooSubscription.billingPeriod,
  },
  async run({ auth, propsValue }) {
    return zooSubscription.change({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: '/org/payment/subscriptions',
      plan: propsValue.planId,
      billingPeriod: propsValue.billingPeriod,
    });
  },
});
