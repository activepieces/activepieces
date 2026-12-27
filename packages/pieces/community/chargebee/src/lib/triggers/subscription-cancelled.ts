import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { subscriptionEventSchema } from '../common/output-schemas';

export const subscriptionCancelled = createTrigger({
  auth: chargebeeAuth,
  name: 'subscription_cancelled',
  classification: 'READ',
  displayName: 'Subscription Cancelled',
  description:
    'Triggers when a subscription is cancelled.',
  aiMetadata: {
    description:
      'Fires when Chargebee records a subscription_cancelled event — a subscription has been cancelled (immediately or at end of term). The payload carries the cancelled subscription with its customer and invoice. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: subscriptionEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_subscriptiwwy3vs',
    eventType: 'subscription_cancelled',
    content: {
      subscription: { ...chargebeeWebhook.sampleSubscription, status: 'cancelled', cancelled_at: 1612890920, cancel_reason: 'not_paid' },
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

const EVENT_TYPE = 'subscription_cancelled';
