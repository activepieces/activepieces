import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const createUserSubscriptionAction = createAction({
  name: 'create_user_subscription',
  classification: 'WRITE',
  displayName: 'Create User Subscription',
  description: 'Create a new subscription for your user account',
  audience: 'both',
  aiMetadata: { description: 'Start a new subscription on the authenticated user account for a given plan slug (free, plus or pro). Use for the individual user; this creates a billable subscription, so calling again may create duplicate subscriptions. Check Get User Subscription first to avoid re-subscribing.', idempotent: false },
  auth: zooAuth,
  // category: 'Payments',
  props: {
    planId: Property.ShortText({
      displayName: 'Plan',
      placeholder: 'pro',
      required: true,
      description: "Zoo's short name for the plan: free, plus or pro.",
    }),
  },
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://api.zoo.dev/user/payment/subscriptions',
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: {
        modeling_app: propsValue.planId,
      },
    });
    return response.body;
  },
});
