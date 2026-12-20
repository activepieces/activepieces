import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { nexapilotAuth } from '../auth';
import { NEXAPILOT_CURRENCIES, nexapilotRequest } from '../common/client';

export const createInvoiceAction = createAction({
  auth: nexapilotAuth,
  name: 'nexapilot_create_invoice',
  displayName: 'Create Invoice',
  description: 'Create a new multi-currency invoice in NexaPilot.',
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description: 'UUID of the customer in NexaPilot.',
      required: true,
    }),
    number: Property.ShortText({
      displayName: 'Invoice Number',
      description: 'Unique invoice reference (e.g. INV-2026-104).',
      required: true,
    }),
    amount: Property.Number({
      displayName: 'Total Amount',
      description: 'Positive invoice amount with up to 2 decimal places.',
      required: true,
    }),
    due_date: Property.ShortText({
      displayName: 'Due Date (YYYY-MM-DD)',
      required: true,
    }),
    issue_date: Property.ShortText({
      displayName: 'Issue Date (YYYY-MM-DD)',
      required: false,
    }),
    currency: Property.StaticDropdown({
      displayName: 'Currency',
      required: false,
      defaultValue: 'USD',
      options: {
        options: NEXAPILOT_CURRENCIES.map((code) => ({
          label: code,
          value: code,
        })),
      },
    }),
    payment_link: Property.ShortText({
      displayName: 'Payment Link (https://)',
      required: false,
    }),
    notes: Property.LongText({
      displayName: 'Invoice Notes',
      required: false,
    }),
  },
  async run(context) {
    const { customer_id, number, amount, due_date, issue_date, currency, payment_link, notes } =
      context.propsValue;
    return nexapilotRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/v1/invoices',
      body: {
        customer_id,
        number,
        amount,
        due_date,
        ...(issue_date ? { issue_date } : {}),
        ...(currency ? { currency } : {}),
        ...(payment_link ? { payment_link } : {}),
        ...(notes ? { notes } : {}),
      },
    });
  },
});
