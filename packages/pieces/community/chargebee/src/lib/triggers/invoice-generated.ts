import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { invoiceEventSchema } from '../common/output-schemas';

export const invoiceGenerated = createTrigger({
  auth: chargebeeAuth,
  name: 'invoice_generated',
  classification: 'READ',
  displayName: 'Invoice Generated',
  description:
    'Triggers when a new invoice is generated for a subscription.',
  aiMetadata: {
    description:
      'Fires when Chargebee records an invoice_generated event — a new invoice has been created (for a subscription or one-time charge). The payload carries the generated invoice. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: invoiceEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_invoicegewwy4m2',
    eventType: 'invoice_generated',
    content: {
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

const EVENT_TYPE = 'invoice_generated';
