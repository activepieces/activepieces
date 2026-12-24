import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const createEvent = createAction({
  name: 'create_event',
  classification: 'WRITE',
  auth: talkableAuth,
  displayName: 'Create event',
  description: 'Create event in Talkable',
  audience: 'both',
  aiMetadata: { description: 'Record a single non-purchase event origin (e.g. a signup or newsletter subscription) in Talkable for a customer by email, used to attribute referrals and trigger rewards. Use for conversion events that are not purchases; requires email, event category, event number, and subtotal. Not idempotent: each call posts a new event (use Create batch of events for multiple at once).', idempotent: false },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: undefined,
      required: true,
    }),
    event_category: Property.ShortText({
      displayName: 'Event category',
      description: undefined,
      required: true,
    }),
    event_number: Property.ShortText({
      displayName: 'Event number',
      description: undefined,
      required: true,
    }),
    subtotal: Property.Number({
      displayName: 'Subtotal',
      description: undefined,
      required: true,
    }),
    first_name: Property.ShortText({
      displayName: 'First name',
      description: undefined,
      required: false,
    }),
    last_name: Property.ShortText({
      displayName: 'Last name',
      description: undefined,
      required: false,
    }),
    username: Property.ShortText({
      displayName: 'Username',
      description: undefined,
      required: false,
    }),
    customer_id: Property.ShortText({
      displayName: 'Customer id',
      description: undefined,
      required: false,
    }),
    custom_properties: Property.Object({
      displayName: 'Custom properties',
      description: undefined,
      required: false,
    }),
    phone_number: Property.ShortText({
      displayName: 'Phone number',
      description: undefined,
      required: false,
    }),
    campaign_tags: Property.ShortText({
      displayName: 'Campaign tags',
      description: undefined,
      required: false,
    }),
    sharing_channels: Property.Array({
      displayName: 'Sharing channels',
      description: undefined,
      required: false,
    }),
    ip_address: Property.ShortText({
      displayName: 'IP address',
      description: undefined,
      required: false,
    }),
    uuid: Property.ShortText({
      displayName: 'UUID',
      description: undefined,
      required: false,
    }),
    created_at: Property.ShortText({
      displayName: 'Created at',
      description: undefined,
      required: false,
    }),
    traffic_source: Property.ShortText({
      displayName: 'Traffic source',
      description: undefined,
      required: false,
    }),
    coupon_codes: Property.Array({
      displayName: 'Coupon codes',
      description: undefined,
      required: false,
    }),
    currency_iso_code: Property.ShortText({
      displayName: 'Currency iso code',
      description: 'Required for multi-currency sites',
      required: false,
      defaultValue: 'USD',
    }),
    custom_field: Property.ShortText({
      displayName: 'Custom field',
      description: undefined,
      required: false,
    }),
    shipping_address: Property.ShortText({
      displayName: 'Shipping address',
      description: undefined,
      required: false,
    }),
    shipping_zip: Property.ShortText({
      displayName: 'Shipping zip',
      description: undefined,
      required: false,
    }),
    items: Property.Json({
      displayName: 'Items',
      description: 'Items of the event. Example: [{"price": 10, "quantity": 1, "product_id": "SKU1"}]',
      required: false,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['origins', 'event'],
      body: { site_slug: site, data: talkableClient.withoutConnection(context.propsValue) },
    });
  },
});
