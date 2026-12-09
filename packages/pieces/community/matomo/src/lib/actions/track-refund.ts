import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const trackRefundAction = createAction({
  name: 'track_refund',
  classification: 'WRITE',
  auth: matomoAuth,
  displayName: 'Track Refund',
  description:
    'Take a refund off the revenue in Matomo. Matomo has no refunds, so this records a second order with a negative total.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lowers the ecommerce revenue of a Matomo site by a refunded amount. Matomo cannot change or delete an order, so this records a new order with a negative total and the ID "<order id>-refund". Revenue goes down on the day of the refund; the order count goes up by one and the original order stays. Requires the original order ID and the amount given back as a positive number. For a second refund of the same order pass a different Refund ID. Sending the same Refund ID again fails with HTTP 400. Matomo does not confirm that it stored the refund.',
    idempotent: false,
  },
  props: {
    order_id: Property.ShortText({
      displayName: 'Order ID',
      description: 'The ID of the order that was refunded.',
      required: true,
    }),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'The amount given back, as a positive number.',
      required: true,
    }),
    refund_id: Property.ShortText({
      displayName: 'Refund ID',
      description:
        'The ID Matomo stores the refund under. Leave empty for the order ID followed by -refund. Fill it in for a second refund of the same order.',
      required: false,
    }),
    site_id: matomoProps.site({ description: 'The site the order was recorded on.' }),
    ...matomoProps.visit,
    ...matomoProps.campaign,
    ...matomoProps.page,
  },
  async run(context) {
    const auth = context.auth.props;
    const { order_id, amount, refund_id } = context.propsValue;
    if (!Number.isFinite(amount) || amount === 0) {
      throw new Error('The Amount must be a number other than 0.');
    }
    const orderId = order_id.trim();
    const refundId = refund_id?.trim() || `${orderId}-refund`;
    const revenue = -Math.abs(amount);
    const tracked = await matomoApi.track({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      params: { idgoal: '0', ec_id: refundId, revenue },
      visit: context.propsValue,
    });
    return { ...tracked, order_id: orderId, refund_id: refundId, revenue };
  },
});
