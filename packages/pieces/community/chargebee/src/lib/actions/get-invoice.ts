import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import { chargebeeRequest, encodeId } from '../common/client';
import { invoiceEnvelopeSchema } from '../common/output-schemas';

export const getInvoice = createAction({
  name: 'get_invoice',
  classification: 'READ',
  auth: chargebeeAuth,
  displayName: 'Get Invoice',
  description: 'Retrieve a Chargebee invoice by ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetch one Chargebee invoice by its exact invoice ID, including status, totals (in minor currency units, e.g. cents), dates and line items. Use List Invoices to find an ID by customer or subscription. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: invoiceEnvelopeSchema,
  props: {
    invoice_id: Property.ShortText({
      displayName: 'Invoice ID',
      required: true,
    }),
  },
  async run(context) {
    return await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: `/invoices/${encodeId({ value: context.propsValue.invoice_id, label: 'Invoice ID' })}`,
      operation: 'get invoice',
    });
  },
});
