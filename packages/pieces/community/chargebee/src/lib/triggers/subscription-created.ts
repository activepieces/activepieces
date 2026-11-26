import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { subscriptionEventSchema } from '../common/output-schemas';

export const subscriptionCreated = createTrigger({
  auth: chargebeeAuth,
  name: 'subscription_created',
  classification: 'READ',
  displayName: 'Subscription Created',
  description:
    'Triggers when a new subscription is created for a customer.',
  aiMetadata: {
    description:
      'Fires when Chargebee records a subscription_created event — a new subscription has been created for a customer. The payload carries the subscription along with its customer and (if applicable) invoice. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: subscriptionEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_subscriptiwwy7vs',
    eventType: 'subscription_created',
    content: {
      subscription: chargebeeWebhook.sampleSubscription,
      customer: chargebeeWebhook.sampleCustomer,
      invoice: chargebeeWebhook.sampleInvoice,
    },
  }),
  async onEnable(context) {
    await chargebeeWebhook.enableWebhook({ context, eventType: EVENT_TYPE });
  },
  async onDisable(context) {
    await chargebeeWebhook.disableWebhook({ context, eventType: EVENT_TYPE });
  },
  async test(context) {
    return chargebeeWebhook.testWebhook({ context, eventType: EVENT_TYPE });
  },
  async run(context) {
    return chargebeeWebhook.runWebhook({ context, eventType: EVENT_TYPE });
  },
});

const EVENT_TYPE = 'subscription_created';
