import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const refund = createAction({
  name: 'refund',
  classification: 'WRITE',
  auth: talkableAuth,
  displayName: 'Refund purchase/event',
  description: 'Mark origin as refund',
  audience: 'both',
  aiMetadata: { description: 'Mark an existing purchase or event origin in Talkable as refunded, identified by its origin slug (the order number of a purchase, or event_category:event_number for an event), optionally with a partial refund subtotal and refund date. Use when an order is returned or canceled so referral attribution is reversed. Not idempotent: each call records a refund against the origin.', idempotent: false },
  props: {
    origin_slug: Property.ShortText({
      displayName: 'Order or event number',
      description: 'The order number of a purchase, for example 1001. For an event: event_category:event_number, for example newsletter_subscription:42.',
      required: true,
    }),
    refund_subtotal: Property.Number({
      displayName: 'Refund subtotal',
      description: undefined,
      required: false,
    }),
    refunded_at: Property.DateTime({
      displayName: 'Refunded date',
      description: undefined,
      required: false,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    const { origin_slug, refund_subtotal, refunded_at } = context.propsValue;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['origins', origin_slug, 'refund'],
      body: {
        site_slug: site,
        data: {
          refunded_at,
          refund_subtotal,
        },
      },
    });
  },
});
