import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { nexapilotAuth } from '../auth';
import { nexapilotRequest } from '../common/client';

export const recordPaymentAction = createAction({
  auth: nexapilotAuth,
  name: 'nexapilot_record_payment',
  displayName: 'Record Payment',
  description:
    'Record a full or partial payment against an invoice. Automatically stops overdue follow-ups once the balance is settled.',
  props: {
    invoice_id: Property.ShortText({
      displayName: 'Invoice ID',
      description: 'UUID of the NexaPilot invoice.',
      required: true,
    }),
    amount: Property.Number({
      displayName: 'Amount Received',
      description: 'Positive amount with up to 2 decimals.',
      required: true,
    }),
    paid_at: Property.ShortText({
      displayName: 'Payment Date (YYYY-MM-DD)',
      required: false,
    }),
    method: Property.ShortText({
      displayName: 'Payment Method',
      description: 'e.g. bank_transfer, stripe, upi, ach',
      required: false,
    }),
    note: Property.LongText({
      displayName: 'Reference / Note',
      required: false,
    }),
  },
  async run(context) {
    const { invoice_id, amount, paid_at, method, note } = context.propsValue;
    return nexapilotRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/v1/payments',
      body: {
        invoice_id,
        amount,
        ...(paid_at ? { paid_at } : {}),
        ...(method ? { method } : {}),
        ...(note ? { note } : {}),
      },
    });
  },
});
