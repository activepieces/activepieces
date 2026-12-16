import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyWebhook } from '../common/webhook';

const EVENT = 'domain_search.completed';

export const domainSearchCompletedTrigger = createTrigger({
  auth: billionverifyAuth,
  name: 'domain_search_completed',
  classification: 'READ',
  displayName: 'Domain Search Completed',
  description:
    'Triggers when a domain search ends (completed, completed with warnings or failed).',
  aiMetadata: {
    description:
      'Fires once each time a domain search ends, with its search_id, status, domain and the number of emails returned; status tells success, warnings and failure apart. Use Get Domain Search with the search_id to get the emails.',
  },
  props: {},
  sampleData: {
    event: EVENT,
    event_timestamp: '2026-02-04T10:32:05Z',
    search_id: 'dsr_e99859c4c3d6ea679b9eb44d4b',
    job_id: 'dsr_e99859c4c3d6ea679b9eb44d4b',
    status: 'completed',
    domain: 'example.com',
    emails_returned: 12,
    truncated: false,
    credits_charged: 60,
  },
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    await billionverifyWebhook.enable({
      store: context.store,
      apiKey: context.auth.secret_text,
      url: context.webhookUrl,
      event: EVENT,
    });
  },
  async onDisable(context) {
    await billionverifyWebhook.disable({
      store: context.store,
      apiKey: context.auth.secret_text,
    });
  },
  async run(context) {
    return billionverifyWebhook.parseDelivery({
      store: context.store,
      request: context.payload,
      event: EVENT,
    });
  },
});
