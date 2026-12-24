import { createTrigger, TriggerStrategy, WebhookRenewStrategy } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { disableWebhook, enableWebhook, receiveWebhookEvent, renewWebhook, WEBHOOK_RENEW_CRON } from '../common/shared-runs';
import { customerAddressEventOutputSchema } from '../common/schemas';

const TRIGGER_NAME = 'customer address created';
const CACHE_KEY = `${TRIGGER_NAME}-trigger-store-key`;
const SEEN_KEY = `${TRIGGER_NAME}-seen-event-hashes`;
const TRIGGER_SCOPE = 'store/customer/address/created';

export const customerAddressCreated = createTrigger({
  auth: bigcommerceAuth,
  name: 'customerAddressCreated',
  classification: 'READ',
  displayName: 'Customer Address Created',
  description: 'Triggers when a new customer address is created. Data ID is the address ID; the customer ID is in Data > Address > Customer ID. It can take a minute to start after the flow is turned on.',
  aiMetadata: {
    description:
      'Fires when a customer address is added to a customer in the BigCommerce store. data.id is the ADDRESS id, not the customer id; the customer id is data.address.customer_id. BigCommerce sends only these ids, not the full address; use Search Customer Address (AI) with that customer id to read it. Repeated deliveries of the same event are ignored.',
  },
  props: {},
  sampleData: {
    producer: 'stores/xqcaklwsso',
    hash: 'd7b899890f5e0e98a3e074f018b14b07d5d89360',
    created_at: 1761808595,
    store_id: '1003425529',
    scope: 'store/customer/address/created',
    data: {
      type: 'customer',
      id: 60,
      address: {
        customer_id: 2,
      },
    },
  },
  outputSchema: customerAddressEventOutputSchema,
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
