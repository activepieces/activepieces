import { stripeApi } from '../common/api';
import { stripeClient } from '../common/client';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { StripeWebhookInformation } from '../common/types';
import { stripeAuth } from '../auth';
import { HttpMethod } from '@activepieces/pieces-common';
import { isEmpty } from '@activepieces/pieces-framework';

type StripeWebhookPayload = {
  data: {
    object: unknown;
  };
};

import { paymentLinkOutputSchema } from '../output-schemas';
export const stripeNewPaymentLink = createTrigger({
  auth: stripeAuth,
  name: 'new_payment_link',
  classification: 'READ',
  displayName: 'New Payment Link',
  description: 'Fires when a payment link is created.',
  aiMetadata: {
    description:
      'Fires when a new payment link is created in Stripe (the payment_link.created event), emitting the new payment link including its shareable URL. Use to react to payment-link creation, such as distributing the URL or logging it.',
  },
  props: {},
  outputSchema: paymentLinkOutputSchema,
  sampleData: {
    id: 'plink_1MoC3ULkdIwHu7ixZjtGpVl2',
    object: 'payment_link',
    active: true,
    after_completion: {
      hosted_confirmation: {
        custom_message: null,
      },
      type: 'hosted_confirmation',
    },
    allow_promotion_codes: false,
    currency: 'usd',
    customer_creation: 'if_required',
    livemode: false,
    metadata: {},
    payment_method_collection: 'always',
    url: 'https://buy.stripe.com/test_cN25nr0iZ7bUa7meUY',
  },
  type: TriggerStrategy.WEBHOOK,

  async onEnable(context) {
    const webhook = await stripeApi.subscribeWebhook({
      auth: context.auth,
      eventName: 'payment_link.created',
      webhookUrl: context.webhookUrl,
    });
    await context.store.put<StripeWebhookInformation>(
      '_new_payment_link_trigger',
      {
        webhookId: webhook.id,
      }
    );
  },

  async onDisable(context) {
    const webhookInfo = await context.store.get<StripeWebhookInformation>(
      '_new_payment_link_trigger'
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
      path: '/payment_links',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      query: {
        limit: '5',
      },
    });

    if (isEmpty(response) || isEmpty(response.data)) return [];

    return response.data;
  },

  async run(context) {
    const payloadBody = context.payload.body as StripeWebhookPayload;
    return [payloadBody.data.object];
  },
});
