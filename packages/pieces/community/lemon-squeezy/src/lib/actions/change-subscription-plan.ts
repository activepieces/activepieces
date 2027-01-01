import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { lemonSqueezyAuth } from '../common/auth';
import { numericId, patchRecord, seg } from '../common/client';
import { productOptions, variantOptions } from '../common/props';
import { flatFields, recordSchema } from '../common/output-schemas';

export const changeSubscriptionPlan = createAction({
  auth: lemonSqueezyAuth,
  name: 'change_subscription_plan',
  displayName: 'Change Subscription Plan',
  description: 'Move a subscription to another variant. This can charge the customer.',
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Moves a Lemon Squeezy subscription to another variant (plan) by subscription ID and variant ID. Can charge the customer: by default the prorated charge goes on the next billing cycle, but Lemon Squeezy may change the billing date or charge immediately when the billing cycle differs, the subscription becomes free or stops being free, or a trial starts or ends. It also charges immediately if requested. Repeating the same change leaves the subscription unchanged.',
    idempotent: true,
  },
  outputSchema: recordSchema(flatFields.subscription),
  props: {
    subscriptionId: Property.ShortText({
      displayName: 'Subscription ID',
      description: 'Numeric ID from a subscription trigger or List Subscriptions.',
      required: true,
      placeholder: '123456',
    }),
    productId: Property.Dropdown({
      displayName: 'Product',
      description: 'Narrows the variant list below.',
      required: false,
      auth: lemonSqueezyAuth,
      refreshers: ['auth'],
      options: async ({ auth }) => productOptions({ auth }),
    }),
    variantId: Property.Dropdown({
      displayName: 'New Variant',
      description: 'The variant (plan) to move the subscription to.',
      required: true,
      auth: lemonSqueezyAuth,
      refreshers: ['auth', 'productId'],
      options: async ({ auth, productId }) => variantOptions({ auth, productId }),
    }),
    billingInfo: Property.MarkDown({
      value: 'Leave both unticked to prorate the charge for the next billing cycle. Lemon Squeezy may still change the billing date or charge immediately if the variant has a different billing cycle (from monthly to yearly, etc), the subscription is no longer free or is now free, or a trial starts or ends. Tick one at most.',
      variant: MarkdownVariant.INFO,
    }),
    invoiceImmediately: Property.Checkbox({
      displayName: 'Charge Prorated Amount Now',
      description: 'Charge the prorated difference now, not at the next renewal.',
      required: false,
      defaultValue: false,
    }),
    disableProrations: Property.Checkbox({
      displayName: 'Disable Proration',
      description: 'Bill the new price from the next renewal, without proration.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    { key: 'subscription', display: 'section', label: 'Subscription', icon: 'tag', props: ['subscriptionId'] },
    { key: 'plan', display: 'section', label: 'New Plan', icon: 'tag', props: ['productId', 'variantId'] },
    { key: 'billing', display: 'section', label: 'Billing', icon: 'sliders', props: ['billingInfo', 'invoiceImmediately', 'disableProrations'] },
  ],
  async run(context) {
    const { auth, propsValue } = context;
    if (propsValue.invoiceImmediately && propsValue.disableProrations) {
      throw new Error('Choose either Charge Prorated Amount Now or Disable Proration, not both.');
    }
    const variantId = Number(numericId({ value: propsValue.variantId, label: 'New Variant' }));
    const attributes: Record<string, unknown> = { variant_id: variantId };
    if (propsValue.invoiceImmediately) attributes['invoice_immediately'] = true;
    if (propsValue.disableProrations) attributes['disable_prorations'] = true;
    const id = numericId({ value: propsValue.subscriptionId, label: 'Subscription ID' });
    return patchRecord({ apiKey: auth.secret_text, type: 'subscriptions', path: `/subscriptions/${seg({ value: id, label: 'Subscription ID' })}`, id: id, attributes: attributes });
  },
});
