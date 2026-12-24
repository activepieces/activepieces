import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId, optionalTrimmed, requireId } from '../common/client';
import { subscriptionChangeSchema } from '../common/output-schemas';

const yesNoOptions = {
  options: [
    { label: 'Yes', value: 'yes' },
    { label: 'No', value: 'no' },
  ],
};

function toFlag({ value, label }: { value: unknown; label: string }): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  const text = optionalTrimmed(value)?.toLowerCase();
  if (text === undefined) {
    return undefined;
  }
  if (text === 'yes' || text === 'true') {
    return true;
  }
  if (text === 'no' || text === 'false') {
    return false;
  }
  throw new Error(`${label} must be Yes or No.`);
}

export const updateSubscriptionItem = createAction({
  name: 'update_subscription_item',
  classification: 'WRITE',
  auth: chargebeeAuth,
  displayName: 'Update Subscription Item',
  description: 'Add an item price to a Chargebee subscription or change its quantity.',
  audience: 'both',
  aiMetadata: {
    description:
      'Change one item on a Chargebee subscription: if the item price is already on the subscription its quantity is set to Quantity, otherwise the item price is added. Other add-ons and charges are kept, but a plan item price replaces the current plan (a subscription has one plan). Any scheduled change already on the subscription is removed (when ramps are not enabled on the site). Never reactivates a cancelled subscription (use Reactivate Subscription for that). May prorate and raise an invoice that charges the customer, depending on Prorate, Invoice Immediately and Apply at Term End. Repeating the same call with the same quantity leaves the subscription unchanged but can still create proration entries, so treat as not idempotent.',
    idempotent: false,
  },
  outputSchema: subscriptionChangeSchema,
  props: {
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      required: true,
    }),
    item_price_id: Property.ShortText({
      displayName: 'Item Price ID',
      description: 'The item price to add or change, for example "pro-plan-USD-monthly".',
      required: true,
    }),
    quantity: Property.Number({
      displayName: 'Quantity',
      description: 'New quantity for quantity-based item prices. Leave empty to keep the current or default quantity.',
      required: false,
    }),
    prorate: Property.StaticDropdown({
      displayName: 'Prorate',
      description: 'Leave empty to use the site default.',
      required: false,
      options: yesNoOptions,
    }),
    invoice_immediately: Property.StaticDropdown({
      displayName: 'Invoice Immediately',
      description: 'Leave empty to use the site default.',
      required: false,
      options: yesNoOptions,
    }),
    end_of_term: Property.StaticDropdown({
      displayName: 'Apply at Term End',
      description: 'Yes schedules the change for the end of the current term.',
      required: false,
      options: yesNoOptions,
    }),
  },
  async run(context) {
    const { subscription_id, item_price_id, quantity, prorate, invoice_immediately, end_of_term } =
      context.propsValue;
    const body: Record<string, unknown> = {
      reactivate: false,
      'subscription_items[item_price_id][0]': requireId({ value: item_price_id, label: 'Item Price ID' }),
    };
    if (quantity !== undefined && quantity !== null) {
      const parsed = Number(quantity);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error('Quantity must be a whole number of at least 1.');
      }
      body['subscription_items[quantity][0]'] = parsed;
    }
    const flags = [
      { key: 'prorate', value: prorate, label: 'Prorate' },
      { key: 'invoice_immediately', value: invoice_immediately, label: 'Invoice Immediately' },
    ];
    for (const { key, value, label } of flags) {
      const flag = toFlag({ value, label });
      if (flag !== undefined) {
        body[key] = flag;
      }
    }
    const atTermEnd = toFlag({ value: end_of_term, label: 'Apply at Term End' });
    if (atTermEnd !== undefined) {
      body['change_option'] = atTermEnd ? 'end_of_term' : 'immediately';
    }
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.POST,
      path: `/subscriptions/${encodeId({ value: subscription_id, label: 'Subscription ID' })}/update_for_items`,
      operation: 'update subscription items',
      body,
    });
  },
});
