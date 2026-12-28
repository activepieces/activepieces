import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { paymentEventSchema } from '../common/output-schemas';

export const paymentFailed = createTrigger({
  auth: chargebeeAuth,
  name: 'payment_failed',
  classification: 'READ',
  displayName: 'Payment Failed',
  description:
    'Triggers when a payment attempt fails. Useful for dunning and retry workflows.',
  aiMetadata: {
    description:
      'Fires when Chargebee records a payment_failed event — an attempt to collect a payment failed. Useful for driving dunning and retry workflows. The payload carries the failed transaction with the related invoice, customer, and subscription. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: paymentEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_paymentfawwy6gd',
    eventType: 'payment_failed',
    content: {
      transaction: { ...chargebeeWebhook.sampleTransaction, status: 'failure', error_code: 'card_declined', error_text: 'Your card was declined.' },
      invoice: { ...chargebeeWebhook.sampleInvoice, status: 'payment_due', amount_paid: 0, amount_due: 1000, paid_at: null },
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

const EVENT_TYPE = 'payment_failed';
