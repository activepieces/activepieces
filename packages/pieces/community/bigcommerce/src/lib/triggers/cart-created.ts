import { createTrigger, TriggerStrategy, WebhookRenewStrategy } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { disableWebhook, enableWebhook, receiveWebhookEvent, renewWebhook, WEBHOOK_RENEW_CRON } from '../common/shared-runs';
import { webhookEventOutputSchema } from '../common/schemas';

const TRIGGER_NAME = 'cart created';
const CACHE_KEY = `${TRIGGER_NAME}-trigger-store-key`;
const SEEN_KEY = `${TRIGGER_NAME}-seen-event-hashes`;
const TRIGGER_SCOPE = 'store/cart/created';

export const cartCreated = createTrigger({
  auth: bigcommerceAuth,
  name: 'cartCreated',
  classification: 'READ',
  displayName: 'Cart Created',
  description: 'Triggers when a new cart is created. It can take a minute to start after the flow is turned on.',
  aiMetadata: {
    description:
      'Fires when a new shopping cart is created in the BigCommerce store (a shopper adds the first item to a fresh cart). The event identifies the new cart. BigCommerce sends only the resource type and ID, not the full record. Repeated deliveries of the same event are ignored.',
  },
  props: {},
  sampleData: {
    producer: 'stores/dxqdddcaklwsso',
    hash: '3610addd127e330084ddddd7ddd09b78abfd1a85',
    created_at: 1761809622,
    store_id: '1003425529',
    scope: 'store/cart/created',
    data: {
      type: 'cart',
      id: 'ss-598f-4c95-813b-0ess950562770d',
    },
  },
  outputSchema: webhookEventOutputSchema,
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
