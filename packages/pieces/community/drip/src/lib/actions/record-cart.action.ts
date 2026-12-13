import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dripAuth } from '../auth';
import { dripApi } from '../common/client';
import { dripProps } from '../common/props';
import { shopperInput, shopperProps } from '../common/shopper';
import { dripOutputSchemas } from '../output-schemas';

export const recordCartAction = createAction({
  auth: dripAuth,
  name: 'record_cart',
  displayName: 'Record Cart Activity',
  description: 'Sends a cart created or updated event to Drip Shopper Activity, e.g. for abandoned-cart workflows.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      "Sends a shopping cart created or updated event for a customer to Drip Shopper Activity, with the cart link and line items, which powers abandoned-cart workflows; Drip creates the person if needed (subscribed unless New Person Status says otherwise) and workflows listening for cart events may send emails. Drip queues it and returns a request ID. Not idempotent: each call adds a cart event to the person's timeline.",
    idempotent: false,
  },
  propertyGroups: [
    { key: 'cart', display: 'section', label: 'Cart', icon: 'inbox', props: ['action', 'cartId', 'cartPublicId', 'cartUrl', 'provider', 'occurredAt'] },
    { key: 'customer', display: 'section', label: 'Customer', icon: 'user', props: ['email', 'personId', 'initialStatus'] },
    { key: 'totals', display: 'section', label: 'Totals', icon: 'sliders', props: ['grandTotal', 'totalDiscounts', 'currency'] },
  ],
  props: {
    accountId: dripProps.accountId(),
    action: Property.StaticDropdown({
      displayName: 'Cart Action',
      required: true,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Created', value: 'created', description: 'New cart', icon: 'inbox' },
          { label: 'Updated', value: 'updated', description: 'Cart changed', icon: 'sliders' },
        ],
      },
    }),
    cartId: Property.ShortText({ displayName: 'Cart ID', description: 'Your unique internal cart ID.', required: true, width: 'half' }),
    cartPublicId: Property.ShortText({ displayName: 'Public Cart Number', required: false, width: 'half' }),
    cartUrl: Property.ShortText({ displayName: 'Cart URL', description: 'Link back to the shopper cart in your store.', placeholder: 'https://shop.example.com/cart/123', required: true }),
    provider: shopperProps.provider,
    occurredAt: shopperProps.occurredAt,
    email: shopperProps.email,
    personId: shopperProps.personId,
    initialStatus: shopperProps.initialStatus,
    grandTotal: Property.Number({ displayName: 'Grand Total', description: 'Cart total after discounts, e.g. 16.99.', required: false, width: 'half' }),
    totalDiscounts: Property.Number({ displayName: 'Total Discounts', required: false, width: 'half' }),
    currency: shopperProps.currency,
    items: Property.Json({
      displayName: 'Items',
      description:
        'Optional JSON array of cart items. Each needs "product_id", "product_variant_id", "name" and "price"; e.g. [{"product_id": "B01", "product_variant_id": "B01", "name": "Water Bottle", "price": 11.16, "quantity": 2}].',
      required: false,
    }),
  },
  outputSchema: dripOutputSchemas.recordCart,
  async run({ auth, propsValue }) {
    const token = auth.secret_text;
    const action = dripApi.requireText({ value: propsValue.action, label: 'Cart Action' });
    const cartId = dripApi.requireText({ value: propsValue.cartId, label: 'Cart ID' });
    const payload = {
      ...shopperInput.person({ email: propsValue.email, personId: propsValue.personId }),
      ...dripApi.compact({
        provider: shopperInput.provider(propsValue.provider),
        action,
        cart_id: cartId,
        cart_url: dripApi.requireText({ value: propsValue.cartUrl, label: 'Cart URL' }),
        initial_status: dripApi.optionalText(propsValue.initialStatus),
        occurred_at: dripApi.parseIsoDate({ value: propsValue.occurredAt, label: 'Occurred At' }),
        cart_public_id: dripApi.optionalText(propsValue.cartPublicId),
        grand_total: shopperInput.amount({ value: propsValue.grandTotal, label: 'Grand Total' }),
        total_discounts: shopperInput.amount({ value: propsValue.totalDiscounts, label: 'Total Discounts' }),
        currency: shopperInput.currency(propsValue.currency),
        items: shopperInput.items({ value: propsValue.items, required: ['product_id', 'product_variant_id', 'name', 'price'] }),
      }),
    };
    const accountId = await dripApi.resolveAccountId({ token, accountId: propsValue.accountId });
    const body = await dripApi.request<unknown>({
      token,
      method: HttpMethod.POST,
      version: 'v3',
      path: `${dripApi.accountPath(accountId)}/shopper_activity/cart`,
      operation: 'record cart activity',
      body: payload,
    });
    return { requestId: shopperInput.requestId(body), cartId, action, accepted: true };
  },
});
