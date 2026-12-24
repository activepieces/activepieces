import { createTrigger, TriggerStrategy, WebhookRenewStrategy } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { disableWebhook, enableWebhook, receiveWebhookEvent, renewWebhook, WEBHOOK_RENEW_CRON } from '../common/shared-runs';
import { customerEventOutputSchema } from '../common/schemas';

const TRIGGER_NAME = 'customer created';
const CACHE_KEY = `${TRIGGER_NAME}-trigger-store-key`;
const SEEN_KEY = `${TRIGGER_NAME}-seen-event-hashes`;
const TRIGGER_SCOPE = 'store/customer/created';

export const customerCreated = createTrigger({
  auth: bigcommerceAuth,
  name: 'customerCreated',
  classification: 'READ',
  displayName: 'Customer Created',
  description: 'Triggers when a new customer is created. It can take a minute to start after the flow is turned on.',
  aiMetadata: {
    description:
      'Fires when a new customer is created in the BigCommerce store. The event identifies the new customer. BigCommerce sends the customer ID and, when known, the channel IDs, not the full record. Repeated deliveries of the same event are ignored.',
  },
  props: {},
  sampleData: {
    producer: 'stores/xqcaklwsso',
    hash: 'd7b899890f5e0e98a3e074f018b14b07d5d89360',
    created_at: 1761808595,
    store_id: '1003425529',
    scope: 'store/customer/created',
    data: {
      type: 'customer',
      id: 2,
      origin_channel_id: 1,
      channel_ids: [1],
    },
  },
  outputSchema: customerEventOutputSchema,
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    await enableWebhook({
      auth: context.auth.props,
      scope: TRIGGER_SCOPE,
      webhookUrl: context.webhookUrl,
      store: context.store,
      cacheKey: CACHE_KEY,
      isRepublish: context.isRepublish,
    });
  },
  renewConfiguration: {
    strategy: WebhookRenewStrategy.CRON,
    cronExpression: WEBHOOK_RENEW_CRON,
  },
  async onRenew(context) {
    await renewWebhook({
      auth: context.auth.props,
      scope: TRIGGER_SCOPE,
      webhookUrl: context.webhookUrl,
      store: context.store,
      cacheKey: CACHE_KEY,
    });
  },
  async onDisable(context) {
    await disableWebhook({
      auth: context.auth.props,
      store: context.store,
      cacheKey: CACHE_KEY,
      isRepublish: context.isRepublish,
    });
  },
  async run(context) {
    return await receiveWebhookEvent({
      auth: context.auth.props,
      store: context.store,
      cacheKey: CACHE_KEY,
      storeKey: SEEN_KEY,
      payload: context.payload,
    });
  },
});
