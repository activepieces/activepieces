import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { createDiscount } from '../api';
import { cartloomAuth } from '../auth';
import { buildProductsDropdown } from '../props';

export const createDiscountAction = createAction({
  name: 'create_discount',
  classification: 'WRITE',
  auth: cartloomAuth,
  displayName: 'Create Discount',
  description: 'Create a discount in Cartloom',
  audience: 'both',
  aiMetadata: { description: 'Creates a new discount in the connected Cartloom store, as either a fixed-amount or percentage discount applied to all products, selected products, or the order total. Use to set up a promotion or coupon; supply a code for a redeemable coupon, or turn on auto to apply the discount without a code (a blank code alone does not make it automatic), and provide start/stop dates. The discount is created switched off unless enabled is true. When the target is product, pass at least one product ID in targetPids. Not idempotent — each call creates a separate discount.', idempotent: false },
  propertyGroups: [
    {
      key: 'discount',
      display: 'section',
      label: 'Discount',
      icon: 'tag',
      props: ['title', 'type', 'amount', 'enabled'],
    },
    {
      key: 'target',
      display: 'section',
      label: 'Applies To',
      icon: 'filter',
      props: ['target', 'optional', 'targetPids', 'targetAmount', 'targetQuantity'],
    },
    {
      key: 'schedule',
      display: 'section',
      label: 'Schedule',
      icon: 'calendar',
      props: ['startDate', 'stopDate'],
    },
    {
      key: 'redemption',
      display: 'section',
      label: 'Code and Limits',
      icon: 'sliders',
      props: ['auto', 'code', 'applyOnce', 'unlimited', 'allowance', 'selfDestruct'],
    },
  ],
  props: {
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'e.g. Summer Sale',
      required: true,
    }),
    enabled: Property.Checkbox({
      displayName: 'Enabled',
      description: 'Customers can only use the discount while this is on.',
      required: false,
      defaultValue: false,
    }),
    auto: Property.Checkbox({
      displayName: 'Apply Automatically',
      description: 'Customers get the discount without entering a code.',
      required: false,
      defaultValue: false,
    }),
    unlimited: Property.Checkbox({
      displayName: 'Unlimited Uses',
      description: 'Turn off to set a Usage Limit.',
      required: false,
      defaultValue: false,
    }),
    selfDestruct: Property.Checkbox({
      displayName: 'Remove After Use',
      description: 'Remove the discount after use. Cartloom calls this Self Destruct.',
      required: false,
      defaultValue: false,
    }),
    applyOnce: Property.Checkbox({
      displayName: 'Apply Once',
      description: 'Apply the discount once per order.',
      required: false,
      defaultValue: false,
    }),
    type: Property.StaticDropdown({
      displayName: 'Discount Type',
      defaultValue: 'fixed',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Fixed Amount', value: 'fixed', description: 'Money off' },
          { label: 'Percentage', value: 'percent', description: 'Percent off' },
        ],
      },
    }),
    amount: Property.Number({
      displayName: 'Amount',
      description: '10 means 10 off or 10%, depending on Discount Type.',
      required: true,
      defaultValue: 0,
    }),
    target: Property.StaticDropdown({
      displayName: 'Discount Target',
      defaultValue: 'all',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'All Products', value: 'all' },
          { label: 'Selected Products', value: 'product' },
          { label: 'Order Total', value: 'total' },
        ],
      },
    }),
    startDate: Property.DateTime({
      displayName: 'Start Date',
      description: 'Uses the UTC date. The time is ignored.',
      placeholder: '2026-03-10',
      width: 'half',
      required: true,
    }),
    stopDate: Property.DateTime({
      displayName: 'Stop Date',
      description: 'Uses the UTC date. The time is ignored.',
      placeholder: '2026-03-20',
      width: 'half',
      required: true,
    }),
    optional: Property.MarkDown({
      value: 'Fill in only the fields that match your **Discount Target**.',
      variant: MarkdownVariant.INFO,
    }),
    code: Property.ShortText({
      displayName: 'Discount Code',
      description: 'What customers enter. Leave blank for no code.',
      placeholder: 'e.g. SUMMER10',
      required: false,
    }),
    targetPids: Property.MultiSelectDropdown({
      auth: cartloomAuth,
      displayName: 'Target Products',
      description: 'For Selected Products: pick at least one product.',
      required: false,
      refreshers: [],
      options: async ({ auth }) => buildProductsDropdown(auth?.props),
    }),
    targetAmount: Property.Number({
      displayName: 'Minimum Order Amount',
      description: 'For Order Total: the order amount that triggers the discount.',
      required: false,
    }),
    targetQuantity: Property.Number({
      displayName: 'Minimum Quantity',
      description: 'For All or Selected Products: the quantity that triggers it.',
      required: false,
      defaultValue: 0,
    }),
    allowance: Property.Number({
      displayName: 'Usage Limit',
      description: 'Total times the discount can be used, when Unlimited Uses is off.',
      required: false,
    }),
  },
  async run(context) {
    return await createDiscount(context.auth.props, {
      enabled: context.propsValue.enabled ? 1 : 0,
      auto: context.propsValue.auto ? 1 : 0,
      unlimited: context.propsValue.unlimited ? 1 : 0,
      self_destruct: context.propsValue.selfDestruct ? 1 : 0,
      apply_once: context.propsValue.applyOnce ? 1 : 0,
      title: context.propsValue.title,
      type: context.propsValue.type,
      amount: context.propsValue.amount,
      target: context.propsValue.target,
      start_date: context.propsValue.startDate.split('T')[0],
      stop_date: context.propsValue.stopDate.split('T')[0],
      code: context.propsValue.code,
      target_pid: context.propsValue.targetPids?.join(','),
      target_amount: context.propsValue.targetAmount,
      target_quantity: context.propsValue.targetQuantity,
      allowance: context.propsValue.allowance,
    });
  },
});
