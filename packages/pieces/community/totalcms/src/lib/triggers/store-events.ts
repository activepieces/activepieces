import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsProps } from '../common/props';
import { totalcmsWebhooks } from '../common/webhooks';
import { totalcmsSamples } from './samples';

export const totalcmsStoreTriggers = storeEvents().map(storeTrigger);

function storeTrigger({ name, displayName, event, when, records, sampleData }: StoreEvent) {
  return createTrigger({
    auth: cmsAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}. Requires Total CMS Pro, 3.7.0 or later, with Commerce.`,
    aiMetadata: {
      description: `Fires once when ${when}, in a Total CMS Commerce store. Amounts are in minor units (cents). The site must run Total CMS Pro 3.7.0 or later and the API key must allow the Webhooks endpoint and reading the store's ${records} collection.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {
      send_through_job_queue: totalcmsProps.sendThroughJobQueue(),
    },
    sampleData,
    async onEnable(context) {
      await totalcmsWebhooks.enable({
        auth: context.auth,
        store: context.store,
        webhookUrl: context.webhookUrl,
        name: displayName,
        events: [event],
        collections: [],
        instant: context.propsValue.send_through_job_queue !== true,
      });
    },
    async onDisable(context) {
      await totalcmsWebhooks.disable({ auth: context.auth, store: context.store });
    },
    async run(context) {
      const received = await totalcmsWebhooks.receive({ store: context.store, payload: context.payload });
      if (received === null || received.event !== event) {
        return [];
      }
      return [totalcmsWebhooks.dataOf(received)];
    },
  });
}

function storeEvents(): StoreEvent[] {
  const { order, subscription, stock } = totalcmsSamples;
  return [
    { name: 'order_created', displayName: 'Order Created', event: 'order.created', when: 'a buyer starts a checkout, before anything is paid', records: 'orders', sampleData: { ...order, paymentStatus: 'pending' } },
    { name: 'order_paid', displayName: 'Order Paid', event: 'order.paid', when: 'the payment for an order is confirmed, renewals of a subscription included', records: 'orders', sampleData: order },
    { name: 'order_fulfilled', displayName: 'Order Fulfilled', event: 'order.fulfilled', when: 'every item of an order that needs delivering has been delivered', records: 'orders', sampleData: { ...order, fulfillmentStatus: 'fulfilled' } },
    { name: 'order_refunded', displayName: 'Order Refunded', event: 'order.refunded', when: 'an order is refunded, in part or in full', records: 'orders', sampleData: { ...order, paymentStatus: 'refunded', refundedTotal: order.grandTotal } },
    { name: 'order_disputed', displayName: 'Order Disputed', event: 'order.disputed', when: 'a buyer disputes the payment for an order', records: 'orders', sampleData: { ...order, paymentStatus: 'disputed' } },
    { name: 'subscription_created', displayName: 'Subscription Created', event: 'subscription.created', when: 'the first payment of a subscription is confirmed', records: 'subscriptions', sampleData: subscription },
    { name: 'subscription_renewed', displayName: 'Subscription Renewed', event: 'subscription.renewed', when: 'a subscription is paid for another period', records: 'subscriptions', sampleData: { ...subscription, renewalCount: 1 } },
    { name: 'subscription_past_due', displayName: 'Subscription Payment Failed', event: 'subscription.past_due', when: 'a renewal charge of a subscription fails', records: 'subscriptions', sampleData: { ...subscription, status: 'past_due', orderId: '' } },
    { name: 'subscription_canceled', displayName: 'Subscription Canceled', event: 'subscription.canceled', when: 'a subscription ends for good', records: 'subscriptions', sampleData: { ...subscription, status: 'canceled', orderId: '' } },
    { name: 'stock_low', displayName: 'Low Stock', event: 'stock.low', when: "a sale takes a product's stock down to the store's Low Stock At with something still left", records: 'products', sampleData: stock },
    { name: 'stock_out', displayName: 'Out of Stock', event: 'stock.out', when: "a sale takes a product's stock down to nothing", records: 'products', sampleData: { ...stock, before: 1, after: 0 } },
  ];
}

type StoreEvent = {
  name: string;
  displayName: string;
  event: string;
  when: string;
  records: string;
  sampleData: Record<string, unknown>;
};
