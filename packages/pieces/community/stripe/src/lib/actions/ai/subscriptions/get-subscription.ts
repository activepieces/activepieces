import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { subscriptionOutputSchema } from '../../../output-schemas';
export const stripeGetSubscription = createAction({
  name: 'get_subscription',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Subscription (Agent)',
  description: 'Retrieve a Stripe subscription by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single Stripe subscription by its subscription ID (e.g., sub_...). Use List/Search Subscriptions to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      description:
        'The subscription ID (e.g., sub_...). Obtain it from List/Search Subscriptions.',
      required: true,
    }),
  },
  outputSchema: subscriptionOutputSchema,
  async run(context) {
    const { subscription_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/subscriptions/${subscription_id}`,
    });
    return response;
  },
});
