import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeWebhook } from '../common/webhook';
import { customerEventSchema } from '../common/output-schemas';

export const customerCreated = createTrigger({
  auth: chargebeeAuth,
  name: 'customer_created',
  classification: 'READ',
  displayName: 'Customer Created',
  description:
    'Triggers when a new customer is created in Chargebee.',
  aiMetadata: {
    description:
      'Fires when Chargebee records a customer_created event — a new customer record has been created. The payload carries the created customer. Only deliveries carrying the per-trigger basic-auth credentials created on enable are accepted; Chargebee allows at most 5 webhook endpoints per site, and each enabled trigger uses one.',
  },
  props: {},
  type: TriggerStrategy.WEBHOOK,
  outputSchema: customerEventSchema,
  sampleData: chargebeeWebhook.buildSampleEvent({
    id: 'ev_customercwwy6nq',
    eventType: 'customer_created',
    content: {
      customer: chargebeeWebhook.sampleCustomer,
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

const EVENT_TYPE = 'customer_created';
