import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { bokioAuth } from '../common/auth';
import { bokioClient } from '../common/client';
import { bokioBuilders, InvoiceChanges } from '../common/builders';
import { bokioSchemas } from '../common/schemas';
import { invoiceIdDropdown } from '../common/props';

async function updateDraftInvoice({
  auth,
  invoiceId,
  changes,
}: {
  auth: { companyId: string; api_key: string };
  invoiceId: string;
  changes: InvoiceChanges;
}): Promise<unknown> {
  const path = `/invoices/${bokioBuilders.requireUuid({ value: invoiceId, kind: 'invoice' })}`;
  const existing = await bokioClient.request<unknown>({
    auth,
    method: HttpMethod.GET,
    path,
    operation: 'get invoice',
  });
  const body = bokioBuilders.mergeInvoiceForUpdate({ existing, changes });
  return bokioClient.request<unknown>({
    auth,
    method: HttpMethod.PUT,
    path,
    operation: 'update invoice',
    body,
  });
}

export const updateAnInvoice = createAction({
  auth: bokioAuth,
  name: 'updateAnInvoice',
  classification: 'WRITE',
  displayName: 'Update an invoice',
  description:
    'Updates a draft invoice in Bokio. Fields you leave empty keep their value; lines keep their values but lose the link to a saved item. Do not run it together with Add line item on the same invoice.',
  audience: 'human',
  aiMetadata: {
    description:
      'Updates a draft invoice in Bokio by reading it, merging the given fields and saving it. Repeating the same update gives the same invoice.',
    idempotent: true,
  },
  outputSchema: bokioSchemas.invoice,
  props: {
    invoiceId: invoiceIdDropdown,
    customerRef: Property.ShortText({
      displayName: 'Customer ID',
      placeholder: 'e.g. 3fa85f64-5717-4562-b3fc-2c963f66afa6',
      description: 'Customer UUID from Find Customer. Another one resets contact, address, buyer and contract reference.',
      required: false,
    }),
    invoiceDate: Property.ShortText({
      displayName: 'Invoice Date',
      description: 'Invoice date (YYYY-MM-DD). Leave empty to keep the current date.',
      required: false,
    }),
    dueDate: Property.ShortText({
      displayName: 'Due Date',
      description: 'Due date (YYYY-MM-DD). Leave empty to keep the current date.',
      required: false,
    }),
    orderNumberReference: Property.ShortText({
      displayName: 'Order Number Reference',
      description: 'Order number. Leave empty to keep it; it cannot be cleared here.',
      required: false,
    }),
    currency: Property.ShortText({
      displayName: 'Currency',
      placeholder: 'e.g. EUR',
      description: 'ISO 4217 code. A new currency also needs a Currency Rate.',
      required: false,
    }),
    currencyRate: Property.Number({
      displayName: 'Currency Rate',
      description: 'Value of 1 unit of the currency in the company currency',
      required: false,
    }),
    lineItemsJson: Property.LongText({
      displayName: 'Line Items (JSON)',
      description:
        'Replaces ALL lines. A line with its own text and VAT is saved as written.',
      placeholder:
        '[{"itemType":"salesItem","description":"Consulting","productType":"services","unitType":"hour","quantity":2,"unitPrice":1000,"taxRate":25}]',
      required: false,
    }),
    invoiceType: Property.StaticDropdown({
      displayName: 'Invoice Type',
      description: 'Bokio only accepts Invoice. Kept so older flows keep working.',
      required: false,
      options: {
        options: [{ label: 'Invoice', value: 'invoice' }],
      },
    }),
  },
  async run(context) {
    const p = context.propsValue;
    return updateDraftInvoice({
      auth: context.auth.props,
      invoiceId: p.invoiceId,
      changes: {
        customerId: p.customerRef,
        invoiceDate: p.invoiceDate,
        dueDate: p.dueDate,
        currency: p.currency,
        currencyRate: p.currencyRate,
        orderNumberReference: p.orderNumberReference,
        lineItems: bokioBuilders.parseLineItemsJson(p.lineItemsJson),
      },
    });
  },
});

export const invoiceUpdater = { updateDraftInvoice };
