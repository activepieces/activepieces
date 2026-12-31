import { stripeProps } from '../common/props';
import { stripeClient } from '../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { stripeAuth } from '../auth';

import { subscriptionOutputSchema } from '../output-schemas';
export const stripeCancelSubscription = createAction({
  name: 'cancel_subscription',
  classification: 'DESTRUCTIVE',
  auth: stripeAuth,
  displayName: 'Cancel Subscription',
  description: 'Cancel a subscription now or at the end of its billing period.',
  audience: 'human',
  aiMetadata: {
    description:
      'Cancels an existing Stripe subscription by its ID, in one of two modes: immediately, or scheduled to end at the close of the current billing period. Use to stop recurring billing for a customer. Effectively idempotent: re-running on an already-canceled subscription leaves it canceled.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'subscription',
      display: 'section',
      label: 'Subscription',
      icon: 'tag',
      props: ['subscription', 'cancel_at_period_end'],
    },
  ],
  props: {
    subscription: stripeProps.subscription({ required: true }),
    cancel_at_period_end: Property.Checkbox({
      displayName: 'Cancel at Period End',
      description:
        'On: it stays active until the period ends. Off: it ends now.',
      required: false,
      defaultValue: false,
    }),
  },
  outputSchema: subscriptionOutputSchema,
  async run(context) {
    const { subscription, cancel_at_period_end } = context.propsValue;

    const client = stripeClient.create({ auth: context.auth });

    if (cancel_at_period_end) {
      return await client.subscriptions.update(subscription, {
        cancel_at_period_end: true,
      });
    } else {
      return await client.subscriptions.cancel(subscription);
    }
  },
});
