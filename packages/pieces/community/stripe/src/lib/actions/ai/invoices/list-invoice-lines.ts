import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { invoiceLineListOutputSchema } from '../../../output-schemas';
export const stripeListInvoiceLines = createAction({
  name: 'list_invoice_lines',
  classification: 'SEARCH',
  auth: stripeAuth,
  displayName: 'List Invoice Lines (Agent)',
  description: 'List the line items on an invoice.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Pages through the line items of a single Stripe invoice. Use when you need only the lines; the lines are also returned inline by Get Invoice. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    invoice_id: Property.ShortText({
      displayName: 'Invoice ID',
      description:
        'The invoice ID (e.g., in_...). Obtain it from List/Search Invoices.',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number to return (1-100, default 10).',
      required: false,
    }),
  },
  outputSchema: invoiceLineListOutputSchema,
  async run(context) {
    const { invoice_id, limit } = context.propsValue;

    const queryParams: QueryParams = {};
    if (limit) queryParams['limit'] = limit.toString();

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/invoices/${invoice_id}/lines`,
      query: queryParams,
    });

    return response;
  },
});
