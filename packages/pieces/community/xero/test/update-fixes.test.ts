import { afterEach, describe, expect, it, vi } from 'vitest';
import '../src';
import { xeroUpdatePurchaseOrder } from '../src/lib/actions/update-purchase-order';
import { xeroUpdateSalesInvoice } from '../src/lib/actions/update-sales-invoice';
import { xeroAddItemsToSalesInvoice } from '../src/lib/actions/add-items-to-sales-invoice';
import { requestedBody, requestedUrl, runAction, stubFetch, stubFetchSequence } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Mark as Sent to Contact', () => {
  it('leaves SentToContact out of a purchase order update when off', async () => {
    const fetchMock = stubFetch({ status: 200, body: { PurchaseOrders: [{ PurchaseOrderID: 'po-1' }] } });
    await runAction({
      action: xeroUpdatePurchaseOrder,
      propsValue: { tenant_id: 'org-1', purchase_order_id: 'po-1', sent_to_contact: false, attention_to: 'Sam' },
    });
    expect(requestedBody({ fetchMock })).toEqual({ PurchaseOrders: [{ PurchaseOrderID: 'po-1', AttentionTo: 'Sam' }] });
  });

  it('sends SentToContact true on a purchase order update when on', async () => {
    const fetchMock = stubFetch({ status: 200, body: { PurchaseOrders: [{ PurchaseOrderID: 'po-1' }] } });
    await runAction({
      action: xeroUpdatePurchaseOrder,
      propsValue: { tenant_id: 'org-1', purchase_order_id: 'po-1', sent_to_contact: true },
    });
    expect(requestedBody({ fetchMock })).toEqual({ PurchaseOrders: [{ PurchaseOrderID: 'po-1', SentToContact: true }] });
  });

  it('leaves SentToContact out of a sales invoice update when off', async () => {
    const fetchMock = stubFetch({ status: 200, body: { Invoices: [{ InvoiceID: 'inv-1' }] } });
    await runAction({
      action: xeroUpdateSalesInvoice,
      propsValue: { tenant_id: 'org-1', invoice_id: 'inv-1', sent_to_contact: false, reference: 'R-1' },
    });
    expect(requestedBody({ fetchMock })).toEqual({ Invoices: [{ InvoiceID: 'inv-1', Type: 'ACCREC', Reference: 'R-1' }] });
  });
});

describe('Invoice line merges keep 4-decimal amounts', () => {
  const existing = {
    Invoices: [
      {
        InvoiceID: 'inv-1',
        LineItems: [{ LineItemID: 'li-1', Description: 'Widget', Quantity: 3, UnitAmount: 10.1234, AccountCode: '200' }],
      },
    ],
  };

  it('update merge reads and writes with unitdp=4 and drops blank sub-fields', async () => {
    const fetchMock = stubFetchSequence({ responses: [{ status: 200, body: existing }, { status: 200, body: existing }] });
    await runAction({
      action: xeroUpdateSalesInvoice,
      propsValue: {
        tenant_id: 'org-1',
        invoice_id: 'inv-1',
        replace_all_line_items: false,
        line_items: [
          { LineItemID: 'li-1', Description: '', Quantity: 5 },
          { LineItemID: '', Description: 'Extra', Quantity: 1, UnitAmount: 2.5, TaxType: null },
        ],
      },
    });
    expect(requestedUrl({ fetchMock, call: 0 })).toBe('https://api.xero.com/api.xro/2.0/Invoices/inv-1?unitdp=4');
    expect(requestedUrl({ fetchMock, call: 1 })).toBe('https://api.xero.com/api.xro/2.0/Invoices/inv-1?unitdp=4');
    expect(requestedBody({ fetchMock, call: 1 })).toMatchObject({
      Invoices: [
        {
          LineItems: [
            { LineItemID: 'li-1', Description: 'Widget', Quantity: 5, UnitAmount: 10.1234, AccountCode: '200' },
            { Description: 'Extra', Quantity: 1, UnitAmount: 2.5 },
          ],
        },
      ],
    });
    const lines = (requestedBody({ fetchMock, call: 1 }) as { Invoices: { LineItems: Record<string, unknown>[] }[] }).Invoices[0].LineItems;
    expect(Object.keys(lines[1])).toEqual(['Description', 'Quantity', 'UnitAmount']);
  });

  it('add items reads and writes with unitdp=4', async () => {
    const fetchMock = stubFetchSequence({ responses: [{ status: 200, body: existing }, { status: 200, body: existing }] });
    await runAction({
      action: xeroAddItemsToSalesInvoice,
      propsValue: { tenant_id: 'org-1', invoice_id: 'inv-1', new_line_items: [{ Description: 'Extra', Quantity: 1 }] },
    });
    expect(requestedUrl({ fetchMock, call: 0 })).toBe('https://api.xero.com/api.xro/2.0/Invoices/inv-1?unitdp=4');
    expect(requestedUrl({ fetchMock, call: 1 })).toBe('https://api.xero.com/api.xro/2.0/Invoices/inv-1?unitdp=4');
    expect(requestedBody({ fetchMock, call: 1 })).toMatchObject({
      Invoices: [{ LineItems: [{ LineItemID: 'li-1', UnitAmount: 10.1234 }, { Description: 'Extra', Quantity: 1 }] }],
    });
  });
});
