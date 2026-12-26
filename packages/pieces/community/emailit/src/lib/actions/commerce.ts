import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitValues } from '../common/values';

function optionalArray(value: unknown, label: string): unknown[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'string'
    ? (() => {
        try {
          return JSON.parse(value);
        } catch {
          throw new Error(`${label} must be valid JSON.`);
        }
      })()
    : value;
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON array.`);
  }
  return parsed;
}

export const upsertProductAction = createAction({
  auth: emailitAuth,
  name: 'upsert_product',
  displayName: 'Create or Sync Product (eCommerce)',
  description: 'Sync a store product into Emailit eCommerce catalog (Pro plan and above).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates or syncs a product in Emailit\'s eCommerce catalog via POST /v2/products with SKU, title, price, currency, inventory, URL, and metadata for product recommendations and order attribution. Requires an Emailit Pro+ plan and Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.commerceRecord,
  propertyGroups: [
    { key: 'product', display: 'section', label: 'Product', icon: 'sliders', props: ['id', 'title', 'sku', 'price', 'currency', 'url', 'image_url', 'inventory_quantity', 'status', 'metadata'] },
  ],
  props: {
    id: Property.ShortText({ displayName: 'External Product ID', required: false }),
    title: Property.ShortText({ displayName: 'Product Title', required: true }),
    sku: Property.ShortText({ displayName: 'SKU', required: false }),
    price: Property.Number({ displayName: 'Price', required: false }),
    currency: Property.ShortText({ displayName: 'Currency', placeholder: 'USD', required: false }),
    url: Property.ShortText({ displayName: 'Product URL', required: false }),
    image_url: Property.ShortText({ displayName: 'Image URL', required: false }),
    inventory_quantity: Property.Number({ displayName: 'Inventory Quantity', required: false }),
    status: Property.ShortText({ displayName: 'Status', placeholder: 'active', required: false }),
    metadata: Property.Json({ displayName: 'Metadata', required: false }),
  },
  async run({ auth, propsValue }) {
    const body = emailitValues.compact({
      id: emailitValues.optionalText(propsValue.id),
      title: emailitValues.requiredText({ value: propsValue.title, label: 'Product Title' }),
      sku: emailitValues.optionalText(propsValue.sku),
      price: typeof propsValue.price === 'number' ? propsValue.price : undefined,
      currency: emailitValues.optionalText(propsValue.currency),
      url: emailitValues.optionalText(propsValue.url),
      image_url: emailitValues.optionalText(propsValue.image_url),
      inventory_quantity: typeof propsValue.inventory_quantity === 'number' ? propsValue.inventory_quantity : undefined,
      status: emailitValues.optionalText(propsValue.status),
      metadata: emailitValues.objectInput({ value: propsValue.metadata, label: 'Metadata' }),
    });
    return emailitClient.request({ auth, method: HttpMethod.POST, path: '/products', body, redactBody: true });
  },
});

export const createOrderAction = createAction({
  auth: emailitAuth,
  name: 'create_order',
  displayName: 'Track Order (eCommerce)',
  description: 'Record an eCommerce order in Emailit for revenue attribution and post-purchase automations (Pro+).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Records an eCommerce order in Emailit via POST /v2/orders with customer email/contact_id, totals, currency, line items, and optional cart_id/audience_id. Triggers order.placed webhooks and post-purchase automations. Requires an Emailit Pro+ plan and Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.commerceRecord,
  propertyGroups: [
    { key: 'order', display: 'section', label: 'Order', icon: 'sliders', props: ['id', 'email', 'contact_id', 'status', 'currency', 'total', 'subtotal', 'discount', 'shipping', 'tax', 'cart_id', 'placed_at', 'items', 'metadata'] },
  ],
  props: {
    id: Property.ShortText({ displayName: 'External Order ID', placeholder: 'order_1042', required: false }),
    email: Property.ShortText({ displayName: 'Customer Email', placeholder: 'ada@example.com', required: false }),
    contact_id: Property.ShortText({ displayName: 'Contact ID', required: false }),
    status: Property.ShortText({ displayName: 'Order Status', placeholder: 'paid', required: false }),
    currency: Property.ShortText({ displayName: 'Currency', placeholder: 'USD', required: false }),
    total: Property.Number({ displayName: 'Total Amount', required: true }),
    subtotal: Property.Number({ displayName: 'Subtotal', required: false }),
    discount: Property.Number({ displayName: 'Discount', required: false }),
    shipping: Property.Number({ displayName: 'Shipping', required: false }),
    tax: Property.Number({ displayName: 'Tax', required: false }),
    cart_id: Property.ShortText({ displayName: 'Cart ID', description: 'Optional cart ID to mark as recovered.', required: false }),
    placed_at: Property.DateTime({ displayName: 'Placed At', required: false }),
    items: Property.Json({ displayName: 'Line Items (JSON Array)', required: false }),
    metadata: Property.Json({ displayName: 'Metadata', required: false }),
  },
  async run({ auth, propsValue }) {
    const body = emailitValues.compact({
      id: emailitValues.optionalText(propsValue.id),
      email: emailitValues.optionalText(propsValue.email),
      contact_id: emailitValues.optionalText(propsValue.contact_id),
      status: emailitValues.optionalText(propsValue.status),
      currency: emailitValues.optionalText(propsValue.currency),
      total: propsValue.total,
      subtotal: typeof propsValue.subtotal === 'number' ? propsValue.subtotal : undefined,
      discount: typeof propsValue.discount === 'number' ? propsValue.discount : undefined,
      shipping: typeof propsValue.shipping === 'number' ? propsValue.shipping : undefined,
      tax: typeof propsValue.tax === 'number' ? propsValue.tax : undefined,
      cart_id: emailitValues.optionalText(propsValue.cart_id),
      placed_at: emailitValues.dateTime(propsValue.placed_at),
      items: optionalArray(propsValue.items, 'Line Items'),
      metadata: emailitValues.objectInput({ value: propsValue.metadata, label: 'Metadata' }),
    });
    return emailitClient.request({ auth, method: HttpMethod.POST, path: '/orders', body, redactBody: true });
  },
});

export const upsertCartAction = createAction({
  auth: emailitAuth,
  name: 'upsert_cart',
  displayName: 'Upsert Cart (eCommerce)',
  description: 'Create or update an active shopping cart in Emailit for abandoned-cart automations (Pro+).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates or updates an active shopping cart in Emailit via POST /v2/carts with cart ID, customer email/contact_id/anonymous_id, checkout URL, line items, and total so Emailit can trigger abandoned-cart workflows. Requires an Emailit Pro+ plan and Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.commerceRecord,
  propertyGroups: [
    { key: 'cart', display: 'section', label: 'Cart', icon: 'sliders', props: ['id', 'email', 'contact_id', 'anonymous_id', 'currency', 'total', 'checkout_url', 'status', 'items'] },
  ],
  props: {
    id: Property.ShortText({ displayName: 'External Cart ID', placeholder: 'cart_987', required: true }),
    email: Property.ShortText({ displayName: 'Customer Email', required: false }),
    contact_id: Property.ShortText({ displayName: 'Contact ID', required: false }),
    anonymous_id: Property.ShortText({ displayName: 'Anonymous ID', required: false }),
    currency: Property.ShortText({ displayName: 'Currency', placeholder: 'USD', required: false }),
    total: Property.Number({ displayName: 'Cart Total', required: false }),
    checkout_url: Property.ShortText({ displayName: 'Checkout URL', required: false }),
    status: Property.ShortText({ displayName: 'Status', placeholder: 'open', required: false }),
    items: Property.Json({ displayName: 'Cart Items (JSON Array)', required: false }),
  },
  async run({ auth, propsValue }) {
    const body = emailitValues.compact({
      id: emailitValues.requiredText({ value: propsValue.id, label: 'External Cart ID' }),
      email: emailitValues.optionalText(propsValue.email),
      contact_id: emailitValues.optionalText(propsValue.contact_id),
      anonymous_id: emailitValues.optionalText(propsValue.anonymous_id),
      currency: emailitValues.optionalText(propsValue.currency),
      total: typeof propsValue.total === 'number' ? propsValue.total : undefined,
      checkout_url: emailitValues.optionalText(propsValue.checkout_url),
      status: emailitValues.optionalText(propsValue.status),
      items: optionalArray(propsValue.items, 'Cart Items'),
    });
    return emailitClient.request({ auth, method: HttpMethod.POST, path: '/carts', body, redactBody: true });
  },
});
