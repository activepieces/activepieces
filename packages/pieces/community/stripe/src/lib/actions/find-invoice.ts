import { stripeApi } from '../common/api';
import { stripeProps } from '../common/props';
import { createAction } from '@activepieces/pieces-framework';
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

    return await stripeApi.getInvoice({
      auth: context.auth,
      invoiceId: invoice_id,
    });
  },
});
