import { stripeUtils } from '../common/utils';
import { stripeClient } from '../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../auth';

import { invoiceOutputSchema } from '../output-schemas';
export const stripeCreateInvoice = createAction({
  name: 'create_invoice',
  classification: 'WRITE',
  auth: stripeAuth,
  displayName: 'Create Invoice',
  description:
    'Create a draft invoice for a customer, billing their pending invoice items.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a draft invoice in Stripe for an existing customer in the given currency. Use to bill a customer for pending invoice items. Requires a valid Stripe customer ID; not idempotent, as each call creates a separate invoice.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'invoice',
      display: 'section',
      label: 'Invoice',
      icon: 'file',
      props: ['customer_id', 'currency', 'description'],
    },
  ],
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description:
        "Starts with cus_. Find it on the customer's page in Stripe.",
      required: true,
      placeholder: 'cus_...',
    }),
    currency: Property.ShortText({
      displayName: 'Currency',
      description: 'Three-letter currency code, e.g. usd or eur.',
      required: true,
      placeholder: 'usd',
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'Memo shown to the customer on the invoice.',
      required: false,
    }),
  },
  outputSchema: invoiceOutputSchema,
  async run(context) {
    const invoice = {
      customer: context.propsValue.customer_id,
      currency: context.propsValue.currency,
      description: context.propsValue.description,
    };

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/invoices',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: stripeUtils.toFormBody({
        customer: invoice.customer,
        currency: invoice.currency,
        description: invoice.description,
        pending_invoice_items_behavior: 'include',
      }),
    });
    return response;
  },
});
