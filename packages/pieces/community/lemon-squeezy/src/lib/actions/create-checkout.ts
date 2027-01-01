import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { isoDateOrUndefined, lsRequest, numericId } from '../common/client';
import { storeOptions, productOptions, variantOptions } from '../common/props';
import { rawSchemas } from '../common/output-schemas';
export const createCheckout = createAction({
  name: 'create_checkout',
  classification: 'WRITE',
  displayName: 'Create Checkout',
  description: 'Create a checkout link for a product variant.',
  audience: 'both',
  aiMetadata: { description: 'Create a hosted Lemon Squeezy checkout URL for a given store and product variant, optionally pre-filling customer email/name, applying a discount code, overriding the price, attaching custom data, or setting a redirect and expiry. Use to generate a payable link to send a customer. Not idempotent: each call creates a new checkout, so repeated calls yield distinct URLs. Requires a store and variant ID.', idempotent: false },
  auth: lemonSqueezyAuth,
  outputSchema: rawSchemas.checkout,
  props: {
    storeId: Property.Dropdown({
      displayName: 'Store',
      description: 'The store the checkout belongs to.',
      required: true,
      auth: lemonSqueezyAuth,
      refreshers: ['auth'],
      options: async ({ auth }) => storeOptions({ auth }),
    }),
    productId: Property.Dropdown({
      displayName: 'Product',
      description: 'Narrows the variant list below.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth', 'storeId'],
      options: async ({ auth, storeId }) => productOptions({ auth, storeId }),
    }),
    variantId: Property.Dropdown({
      displayName: 'Variant',
      description: 'The product variant to create a checkout for.',
      required: true,
      auth: lemonSqueezyAuth,
      refreshers: ['auth', 'productId'],
      options: async ({ auth, productId }) => variantOptions({ auth, productId }),
    }),
    customerInfo: Property.MarkDown({
      value: 'Pre-filled on the checkout page.',
      variant: MarkdownVariant.INFO,
    }),
    customerName: Property.ShortText({
      displayName: 'Customer Name',
      required: false,
      placeholder: 'Jane Doe',
      width: 'half',
    }),
    customerEmail: Property.ShortText({
      displayName: 'Customer Email',
      required: false,
      placeholder: 'jane@example.com',
      width: 'half',
    }),
    discountCode: Property.ShortText({
      displayName: 'Discount Code',
      description: 'Applied to the checkout automatically.',
      required: false,
      placeholder: 'SUMMER20',
    }),
    customPrice: Property.Number({
      displayName: 'Custom Price',
      description: 'In cents (999 = $9.99). Subscriptions renew at this price.',
      required: false,
    }),
    redirectUrl: Property.ShortText({
      displayName: 'Redirect URL',
      description: 'Where the customer goes after paying.',
      required: false,
      placeholder: 'https://example.com/thanks',
    }),
    expiresAt: Property.ShortText({
      displayName: 'Expires At',
      description: 'When the link stops working. Empty: it never expires.',
      required: false,
      placeholder: '2026-12-31T23:59:59Z',
    }),
    customData: Property.Json({
      displayName: 'Custom Data',
      description: 'Key-value pairs saved on the order and sent in webhooks.',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    { key: 'product', display: 'section', label: 'Product', icon: 'tag', props: ['storeId', 'productId', 'variantId'] },
    { key: 'customer', display: 'section', label: 'Customer', icon: 'user', props: ['customerInfo', 'customerName', 'customerEmail'] },
    { key: 'options', display: 'section', label: 'Options', icon: 'sliders', props: ['discountCode', 'customPrice', 'redirectUrl', 'expiresAt'] },
  ],
  async run(context) {
    const { auth, propsValue } = context;
    const storeId = numericId({ value: propsValue.storeId, label: 'Store' });
    const variantId = numericId({ value: propsValue.variantId, label: 'Variant' });
    const expiresAt = isoDateOrUndefined({ value: propsValue.expiresAt, label: 'Expires At' });

    const customData = propsValue.customData;
    if (customData !== undefined && customData !== null && (typeof customData !== 'object' || Array.isArray(customData))) {
      throw new Error('Custom Data must be a JSON object of key-value pairs, for example {"user_id": "123"}.');
    }
    const customPrice = propsValue.customPrice;
    if (customPrice !== undefined && customPrice !== null && (!Number.isInteger(Number(customPrice)) || Number(customPrice) < 0)) {
      throw new Error('Custom Price must be a whole number of cents (0 or more).');
    }

    const checkoutData: Record<string, unknown> = {};
    if (propsValue.customerEmail) checkoutData['email'] = propsValue.customerEmail;
    if (propsValue.customerName) checkoutData['name'] = propsValue.customerName;
    if (propsValue.discountCode) checkoutData['discount_code'] = propsValue.discountCode;
    if (customData && Object.keys(customData).length > 0) checkoutData['custom'] = customData;

    const attributes: Record<string, unknown> = {};
    if (Object.keys(checkoutData).length > 0) attributes['checkout_data'] = checkoutData;
    if (propsValue.redirectUrl) attributes['product_options'] = { redirect_url: propsValue.redirectUrl };
    if (customPrice !== undefined && customPrice !== null) attributes['custom_price'] = Number(customPrice);
    if (expiresAt) attributes['expires_at'] = expiresAt;

    const response = await lsRequest({
      apiKey: auth.secret_text,
      method: 'POST',
      path: '/checkouts',
      body: {
        data: {
          type: 'checkouts',
          attributes,
          relationships: {
            store: { data: { type: 'stores', id: storeId } },
            variant: { data: { type: 'variants', id: variantId } },
          },
        },
      },
    });

    return response.body;
  },
});
