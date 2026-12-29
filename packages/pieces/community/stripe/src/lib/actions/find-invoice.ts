import { stripeProps } from '../common/props';
import { stripeClient } from '../common/client';
import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../auth';

import { invoiceOutputSchema } from '../output-schemas';
export const stripeFindInvoice = createAction({
  name: 'find_invoice',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Find Invoice',
  description: 'Look up an invoice and its details.',
  audience: 'human',
  aiMetadata: {
    description:
      'Fetches a single Stripe invoice by its unique invoice ID (e.g., in_...). Use when you already have the exact invoice ID and need its current details. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    invoice_id: stripeProps.invoice({ required: true }),
  },
  outputSchema: invoiceOutputSchema,
  async run(context) {
    const { invoice_id } = context.propsValue;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/invoices/${invoice_id}`,
    });

    return response;
  },
});
