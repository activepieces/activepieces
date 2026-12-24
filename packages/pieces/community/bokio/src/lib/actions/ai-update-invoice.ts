import { createAction, Property } from '@activepieces/pieces-framework';
import { bokioAuth } from '../common/auth';
import { bokioSchemas } from '../common/schemas';
import { invoiceUpdater } from './update-an-invoice';

export const aiUpdateInvoice = createAction({
  auth: bokioAuth,
  name: 'ai_update_invoice',
  classification: 'WRITE',
  displayName: 'Update Draft Invoice',
  description: 'Changes header fields of a draft invoice in Bokio.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Changes header fields of an existing DRAFT invoice (invoiceId from List Invoices) and returns the updated invoice. Only the fields you pass change; all other fields and the values of every line are kept (a line loses only its itemRef link to a saved item), and an empty value never clears a field. Replacing the customer also resets the contact, delivery address, buyer and contract reference, and is refused on a draft with a tax reduction; a new currency needs currencyRate. It reads and then saves the whole invoice, so never run it at the same time as Add Invoice Line Item on the same invoice. Dates are YYYY-MM-DD. Does not edit line items (use Add Invoice Line Item). Fails on published invoices. Idempotent: repeating the same change gives the same invoice.',
    idempotent: true,
  },
  outputSchema: bokioSchemas.invoice,
  props: {
    invoiceId: Property.ShortText({
      displayName: 'Invoice ID',
      placeholder: 'e.g. 3fa85f64-5717-4562-b3fc-2c963f66afa6',
      description: 'Draft invoice UUID from List Invoices or Create Draft Invoice.',
      required: true,
    }),
    customerId: Property.ShortText({
      displayName: 'Customer ID',
      placeholder: 'e.g. 3fa85f64-5717-4562-b3fc-2c963f66afa6',
      description: 'Customer UUID from Find Customer. Omit to keep.',
      required: false,
    }),
    invoiceDate: Property.ShortText({
      displayName: 'Invoice Date',
      description: 'YYYY-MM-DD. Omit to keep.',
      required: false,
    }),
    dueDate: Property.ShortText({
      displayName: 'Due Date',
      description: 'YYYY-MM-DD. Omit to keep.',
      required: false,
    }),
    currency: Property.ShortText({
      displayName: 'Currency',
      description: 'ISO 4217 code. Omit to keep.',
      required: false,
    }),
    currencyRate: Property.Number({
      displayName: 'Currency Rate',
      description: 'Value of 1 unit in SEK, e.g. 11.2. Required with a new currency.',
      required: false,
    }),
    orderNumberReference: Property.ShortText({
      displayName: 'Order Number Reference',
      description: 'Omit to keep.',
      required: false,
    }),
  },
  async run(context) {
    const p = context.propsValue;
    return invoiceUpdater.updateDraftInvoice({
      auth: context.auth.props,
      invoiceId: p.invoiceId,
      changes: {
        customerId: p.customerId,
        invoiceDate: p.invoiceDate,
        dueDate: p.dueDate,
        currency: p.currency,
        currencyRate: p.currencyRate,
        orderNumberReference: p.orderNumberReference,
      },
    });
  },
});
