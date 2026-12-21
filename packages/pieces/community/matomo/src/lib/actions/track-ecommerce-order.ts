import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const trackEcommerceOrderAction = createAction({
  name: 'track_ecommerce_order',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Track Ecommerce Order',
  description: 'Record a sale in Matomo from your server, for checkouts where the Matomo tracking code does not run',
  audience: 'both',
  aiMetadata: {
    description:
      'Records an ecommerce order on a Matomo site through the Tracking API, so the sale shows in the Ecommerce reports. Use when the checkout happens where the Matomo JavaScript does not run, such as a hosted cart, by calling it from the order webhook. Requires the order ID and the grand total; items, subtotal, tax, shipping and discount are optional. Pass a Visitor ID or User ID to attach the order to an existing visitor, and a campaign, referrer or country to credit it. Ecommerce must be enabled for the site in Matomo. Matomo keeps one order per order ID on a site: sending the same ID again fails with HTTP 400. Matomo does not confirm that it stored the order.',
    idempotent: false,
  },
  props: {
    order_id: Property.ShortText({
      displayName: 'Order ID',
      description: 'The unique ID of the order. Matomo keeps one order per ID on a site.',
      required: true,
    }),
    revenue: Property.Number({
      displayName: 'Revenue',
      description: 'The grand total of the order, with tax, shipping and discount applied.',
      required: true,
    }),
    items: matomoProps.items({ description: 'The products in the order.' }),
    subtotal: Property.Number({
      displayName: 'Subtotal',
      description: 'The total of the items, before tax and shipping.',
      required: false,
    }),
    tax: Property.Number({ displayName: 'Tax', required: false }),
    shipping: Property.Number({ displayName: 'Shipping', required: false }),
    discount: Property.Number({ displayName: 'Discount', required: false }),
    site_id: matomoProps.site({ description: 'The site to record the order on.' }),
    ...matomoProps.visit,
    ...matomoProps.campaign,
    ...matomoProps.page,
  },
  async run(context) {
    const auth = context.auth.props;
    const { order_id, revenue, items, subtotal, tax, shipping, discount } = context.propsValue;
    const orderId = order_id.trim();
    const tracked = await matomoApi.track({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      params: {
        idgoal: '0',
        ec_id: orderId,
        revenue,
        ec_st: subtotal,
        ec_tx: tax,
        ec_sh: shipping,
        ec_dt: discount,
        ec_items: matomoApi.orderItems(items),
      },
      visit: context.propsValue,
    });
    return { ...tracked, order_id: orderId, revenue };
  },
});
