import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, optionalTrimmed, requireId } from '../common/client';
import { invoiceEnvelopeSchema } from '../common/output-schemas';

export const addChargeToSubscription = createAction({
  name: 'add_charge_to_subscription',
  classification: 'WRITE',
  auth: chargebeeAuth,
  displayName: 'Create One-Time Charge',
  description: 'Invoice a one-time charge against a Chargebee subscription.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a Chargebee invoice for a one-time charge on a subscription (amount in minor currency units, e.g. cents, in the subscription currency). If auto collection is on, Chargebee charges the customer payment method immediately. Moves money: confirm the amount first. Not idempotent: every call creates a new invoice and charge.',
    idempotent: false,
  },
  outputSchema: invoiceEnvelopeSchema,
  props: {
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      required: true,
    }),
    amount: Property.Number({
      displayName: 'Amount (Minor Units)',
      description: 'Amount in the smallest currency unit, for example 1000 for $10.00.',
      required: true,
    }),
    description: Property.ShortText({
      displayName: 'Description',
      description: 'Shown on the invoice line.',
      required: true,
    }),
  },
  async run(context) {
    const { subscription_id, amount, description } = context.propsValue;
    const parsed = Number(amount);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error('Amount must be a whole number of minor units of at least 1.');
    }
    const text = optionalTrimmed(description);
    if (text === undefined) {
      throw new Error('Description is required.');
    }
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.POST,
      path: '/invoices/create_for_charge_items_and_charges',
      operation: 'create one-time charge',
      body: {
        subscription_id: requireId({ value: subscription_id, label: 'Subscription ID' }),
        'charges[amount][0]': parsed,
        'charges[description][0]': text,
      },
    });
  },
});
