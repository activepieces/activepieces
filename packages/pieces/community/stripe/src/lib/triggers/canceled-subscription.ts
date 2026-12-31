import { stripeApi } from '../common/api';
import { stripeClient } from '../common/client';
import {
  createTrigger,
  TriggerStrategy,
  Property,
} from '@activepieces/pieces-framework';

import { StripeWebhookInformation } from '../common/types';
import { stripeAuth } from '../auth';
import { HttpMethod } from '@activepieces/pieces-common';
import { isEmpty } from '@activepieces/pieces-framework';

type StripeWebhookPayload = {
  data: {
    object: {
      [key: string]: unknown;
    };
  };
};

import { subscriptionOutputSchema } from '../output-schemas';
export const stripeCanceledSubscription = createTrigger({
  auth: stripeAuth,
  name: 'canceled_subscription',
  classification: 'READ',
  displayName: 'Canceled Subscription',
  description: 'Fires when a subscription ends.',
  aiMetadata: {
    description:
      'Fires when a subscription is canceled in Stripe (the customer.subscription.deleted event), emitting the canceled subscription including any cancellation details. An optional customer ID filter narrows firing to one customer. Use to react to churn, such as revoking access or sending a win-back flow.',
  },
  props: {
    customer: Property.ShortText({
      displayName: 'Customer ID',
      description: 'Only subscriptions for this customer. Empty: all.',
      placeholder: 'cus_...',
      required: false,
    }),
  },

  outputSchema: subscriptionOutputSchema,
  sampleData: {
    id: 'sub_1MlPf9LkdIwHu7ixB6VIYRyX',
    object: 'subscription',
    application: null,
    application_fee_percent: null,
    billing_cycle_anchor: 1678768838,
    cancel_at_period_end: false,
    canceled_at: 1678768842,
    cancellation_details: {
      comment: 'User requested cancellation via support.',
      feedback: 'missing_features',
      reason: 'cancellation_requested',
    },
    collection_method: 'charge_automatically',
    created: 1678768838,
    currency: 'usd',
    customer: 'cus_NWSaVkvdacCUi4',
    ended_at: 1678768842,
    items: {
      object: 'list',
      data: [
        {
          id: 'si_NWSaWTp80M123q',
          object: 'subscription_item',
          price: {
            id: 'price_1MlPf7LkdIwHu7ixgcbP7cwE',
            object: 'price',
            active: true,
            currency: 'usd',
            product: 'prod_NWSaMgipulx8IQ',
            type: 'recurring',
            unit_amount: 1099,
          },
          quantity: 1,
        },
      ],
    },
    latest_invoice: 'in_1MlPf9LkdIwHu7ixEo6hdgCw',
    livemode: false,
    metadata: {},
    start_date: 1678768838,
    status: 'canceled',
  },
  type: TriggerStrategy.WEBHOOK,

  async onEnable(context) {
    const webhook = await stripeApi.subscribeWebhook({
      auth: context.auth,
      eventName: 'customer.subscription.deleted',
      webhookUrl: context.webhookUrl,
    });
    await context.store.put<StripeWebhookInformation>(
      '_canceled_subscription_trigger',
      {
        webhookId: webhook.id,
      }
    );
  },

  async onDisable(context) {
    const webhookInfo = await context.store.get<StripeWebhookInformation>(
      '_canceled_subscription_trigger'
    );
    if (webhookInfo !== null && webhookInfo !== undefined) {
      await stripeApi.unsubscribeWebhook({
        auth: context.auth,
        webhookId: webhookInfo.webhookId,
      });
    }
  },
  async test(context) {
    const response = await stripeClient.request<{ data: { id: string }[] }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/subscriptions',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      query: {
        status: 'canceled',
        limit: '5',
      },
    });

    if (isEmpty(response) || isEmpty(response.data)) return [];

    return response.data;
  },

  async run(context) {
    const payloadBody = context.payload.body as StripeWebhookPayload;
    const subscriptionObject = payloadBody.data.object;
    const { customer } = context.propsValue;

    if (customer && subscriptionObject['customer'] !== customer) {
      return [];
    }

    return [subscriptionObject];
  },
});
