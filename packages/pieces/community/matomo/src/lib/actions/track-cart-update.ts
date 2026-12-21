import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const trackCartUpdateAction = createAction({
  name: 'track_cart_update',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Track Cart Update',
  description: 'Record what is in a cart, so Matomo can report carts that were abandoned',
  audience: 'both',
  aiMetadata: {
    description:
      'Records the current content and total of a shopping cart on a Matomo site through the Tracking API. Matomo reports the cart as abandoned unless an ecommerce order follows in the same visit, so send the same Visitor ID or User ID as the later Track Ecommerce Order call. Requires the cart total; send every item in the cart each time, not only the one that changed. Ecommerce must be enabled for the site. Matomo does not confirm that it stored the cart. Sending the same cart again for the same visit replaces it.',
    idempotent: false,
  },
  props: {
    revenue: Property.Number({
      displayName: 'Cart Total',
      description: 'The total of everything in the cart.',
      required: true,
    }),
    items: matomoProps.items({ description: 'Everything in the cart now, not only what changed.' }),
    site_id: matomoProps.site({ description: 'The site to record the cart on.' }),
    ...matomoProps.visit,
    ...matomoProps.campaign,
    ...matomoProps.page,
  },
  async run(context) {
    const auth = context.auth.props;
    const { revenue, items } = context.propsValue;
    const tracked = await matomoApi.track({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      params: { idgoal: '0', revenue, ec_items: matomoApi.orderItems(items) },
      visit: context.propsValue,
    });
    return { ...tracked, cart_total: revenue };
  },
});
