import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { paymentEventSchema } from '../common/output-schemas';

export const paymentSucceeded = createTrigger({
  auth: chargebeeAuth,
  name: 'payment_succeeded',
  classification: 'READ',
  displayName: 'Payment Succeeded',
  description:
    'Triggers when a payment is successfully collected.',
  aiMetadata: {
    description:
      'Fires when Chargebee records a payment_succeeded event — a payment was successfully collected. The payload carries the transaction along with the related invoice, customer, and subscription. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: paymentEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_paymentsuwwy8bw',
    eventType: 'payment_succeeded',
    content: {
      transaction: chargebeeWebhook.sampleTransaction,
      invoice: chargebeeWebhook.sampleInvoice,
      customer: chargebeeWebhook.sampleCustomer,
      subscription: chargebeeWebhook.sampleSubscription,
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

const EVENT_TYPE = 'payment_succeeded';
