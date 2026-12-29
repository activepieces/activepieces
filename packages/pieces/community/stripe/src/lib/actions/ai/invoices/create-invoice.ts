import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { invoiceOutputSchema } from '../../../output-schemas';
export const stripeCreateInvoiceAi = createAction({
  name: 'create_invoice_ai',
  classification: 'WRITE',
  auth: stripeAuth,
  displayName: 'Create Invoice (Agent)',
  description: 'Create a draft invoice in Stripe.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Creates a draft invoice for an existing customer in the given currency. Use to bill a customer for pending invoice items; add lines with Create Invoice Item / Add Invoice Lines, then Finalize Invoice and Send Invoice. Requires a valid customer ID. Not idempotent: each call creates a separate invoice.',
    idempotent: false,
  },
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description:
        'The Stripe customer ID (e.g., cus_...). Obtain it from Search Customers or List Customers.',
      required: true,
    }),
    currency: Property.ShortText({
      displayName: 'Currency',
      description: 'The three-letter ISO currency code (e.g., usd).',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'Description for the invoice.',
      required: false,
    }),
    collection_method: Property.StaticDropdown({
      displayName: 'Collection Method',
      description:
        "How to collect payment. 'charge_automatically' (default) charges the customer's default payment method once the invoice is finalized with Auto Advance = Yes; 'send_invoice' emails the customer a payable invoice (requires Days Until Due) and is the only method that lets you later call Send Invoice.",
      required: false,
      options: {
        options: [
          { label: 'Charge automatically', value: 'charge_automatically' },
          { label: 'Send invoice (email)', value: 'send_invoice' },
        ],
      },
    }),
    days_until_due: Property.Number({
      displayName: 'Days Until Due',
      description:
        "Number of days until the invoice is due. Required when Collection Method is 'send_invoice'. Given without a Collection Method, the invoice is set to 'send_invoice'.",
      required: false,
    }),
  },
  outputSchema: invoiceOutputSchema,
  async run(context) {
    const {
      customer_id,
      currency,
      description,
      collection_method,
      days_until_due,
    } = context.propsValue;

    const hasDaysUntilDue =
      days_until_due !== undefined && days_until_due !== null;
    const method =
      collection_method || (hasDaysUntilDue ? 'send_invoice' : undefined);

    if (method === 'send_invoice' && !hasDaysUntilDue) {
      throw new Error(
        "days_until_due is required when collection_method is 'send_invoice'."
      );
    }
    if (method === 'charge_automatically' && hasDaysUntilDue) {
      throw new Error(
        "Days Until Due only applies when Collection Method is 'send_invoice'."
      );
    }

    const body: { [key: string]: unknown } = {
      customer: customer_id,
      currency,
      pending_invoice_items_behavior: 'include',
    };
    if (description) body.description = description;
    if (method) body.collection_method = method;
    if (hasDaysUntilDue) body.days_until_due = days_until_due;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/invoices',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    return response;
  },
});
