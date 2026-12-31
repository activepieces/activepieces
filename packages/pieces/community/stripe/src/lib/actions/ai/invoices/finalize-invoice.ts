import { stripeAiProps } from '../../../common/ai-props';
import { stripeUtils } from '../../../common/utils';
import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { invoiceOutputSchema } from '../../../output-schemas';
export const stripeFinalizeInvoice = createAction({
  name: 'finalize_invoice',
  classification: 'WRITE',
  auth: stripeAuth,
  displayName: 'Finalize Invoice (Agent)',
  description: 'Finalize a draft invoice so it becomes payable.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Finalizes a draft Stripe invoice, locking its line items and making it payable. Use after adding all line items and before Send Invoice. auto_advance takes true, false or unchanged; leave it out or pass unchanged to keep the current automatic collection setting. Invoices created through the API start with auto_advance false, so Stripe charges a charge-automatically invoice only when auto_advance is true: pass true to have the customer charged. Not idempotent: it errors if the invoice is already finalized.',
    idempotent: false,
  },
  props: {
    invoice_id: Property.ShortText({
      displayName: 'Invoice ID',
      description:
        'The draft invoice ID (e.g., in_...). Obtain it from List/Search Invoices.',
      required: true,
    }),
    auto_advance: stripeAiProps.triStateProp({
      displayName: 'Auto Advance',
      description:
        'Yes enables auto-collection, No disables it (no list: "true"/"false"). Choose Yes to have Stripe charge a charge-automatically invoice; left empty, the current setting is kept, which is off for invoices created through the API.',
    }),
  },
  outputSchema: invoiceOutputSchema,
  async run(context) {
    const { invoice_id } = context.propsValue;
    const auto_advance = stripeUtils.triStateValue({
      value: context.propsValue.auto_advance,
      displayName: 'Auto Advance',
    });

    const body: { [key: string]: unknown } = {};
    if (auto_advance !== undefined) body.auto_advance = auto_advance;

    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.POST,
      path: `/invoices/${invoice_id}/finalize`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    return response;
  },
});
