import { createTrigger, TriggerStrategy, WebhookRenewStrategy } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { disableWebhook, enableWebhook, receiveWebhookEvent, renewWebhook, WEBHOOK_RENEW_CRON } from '../common/shared-runs';
import { abandonedCartEventOutputSchema } from '../common/schemas';

const TRIGGER_NAME = 'abandoned cart';
const CACHE_KEY = `${TRIGGER_NAME}-trigger-store-key`;
const SEEN_KEY = `${TRIGGER_NAME}-seen-event-hashes`;
const TRIGGER_SCOPE = 'store/cart/abandoned';

export const abandonedCart = createTrigger({
  auth: bigcommerceAuth,
  name: 'abandonedCart',
  classification: 'READ',
  displayName: 'Abandoned Cart',
  description: 'Triggers when a cart is abandoned. It can take a minute to start after the flow is turned on.',
  aiMetadata: {
    description:
      'Fires when a shopper abandons a cart in the BigCommerce store (the cart sits inactive without checkout completing). The event identifies the affected cart; use it to drive abandoned-cart recovery flows. BigCommerce sends the cart ID and the abandoned cart token (data.token), not the full record. Repeated deliveries of the same event are ignored.',
  },
  props: {},
  sampleData:{
    producer: 'stores/dxqdddcaklwsso',
    hash: '3610addd127e330084ddddd7ddd09b78abfd1a85',
    created_at: 1761809622,
    store_id: '1003425529',
    scope: 'store/cart/abandoned',
    data: {
      type: 'cart',
      id: 'ss-598f-4c95-813b-0ess950562770d',
      token: '2a3ce8d9b39a4e3ab5c4e4b6b8f4e7d2',
    },
  },
  outputSchema: abandonedCartEventOutputSchema,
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
