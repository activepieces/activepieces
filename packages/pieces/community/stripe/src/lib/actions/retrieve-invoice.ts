import { stripeProps } from '../common/props';
import { stripeClient } from '../common/client';
import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../auth';

import { invoiceOutputSchema } from '../output-schemas';
export const stripeRetrieveInvoice = createAction({
  name: 'retrieve_invoice',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Retrieve Invoice',
  description: 'Get the full details of an invoice.',
  audience: 'human',
  aiMetadata: {
    description:
      'Fetches the full details of a single Stripe invoice by its invoice ID (e.g., in_...). Use when you have the exact invoice ID and need its current status, amounts, or hosted/PDF links. Read-only and idempotent.',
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
