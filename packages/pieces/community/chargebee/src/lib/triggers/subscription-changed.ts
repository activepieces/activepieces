import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { subscriptionEventSchema } from '../common/output-schemas';

export const subscriptionChanged = createTrigger({
  auth: chargebeeAuth,
  name: 'subscription_changed',
  classification: 'READ',
  displayName: 'Subscription Changed',
  description:
    'Triggers when a subscription is updated — plan change, quantity, or add-ons.',
  aiMetadata: {
    description:
      'Fires when Chargebee records a subscription_changed event — an existing subscription was modified (plan/item price change, quantity, or add-ons). The payload carries the updated subscription with its customer and invoice. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: subscriptionEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_subscriptiwwy6f7',
    eventType: 'subscription_changed',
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

const EVENT_TYPE = 'subscription_changed';
