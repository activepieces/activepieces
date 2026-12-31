import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { HttpMethod } from '@activepieces/pieces-common';
import { zooSubscription } from '../../common/zoo-subscription';

export const updateOrgSubscriptionAction = createAction({
  name: 'update_org_subscription',
  classification: 'WRITE',
  displayName: 'Update Organization Subscription',
  description: 'Update the subscription for your organization',
  audience: 'both',
  aiMetadata: { description: 'Change the organization\'s existing subscription to the given plan slug (team or enterprise). Use to switch the org\'s plan once a subscription exists; to start one from scratch use the create org subscription action. Not idempotent: it writes the plan and may trigger billing changes. Optional billingPeriod: monthly or yearly; empty leaves the period to Zoo. Fails when the payment needs an extra card check, is declined or is canceled; the plan then has not changed, so finish it in the Zoo account instead of retrying.', idempotent: false },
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
      method: HttpMethod.PUT,
      path: '/org/payment/subscriptions',
      plan: propsValue.planId,
      billingPeriod: propsValue.billingPeriod,
    });
  },
});
