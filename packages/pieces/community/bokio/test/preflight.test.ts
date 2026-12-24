import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';
import { addLineItemToInvoice } from '../src/lib/actions/add-line-item-to-invoice';
import { aiAddInvoiceLineItem } from '../src/lib/actions/ai-add-invoice-line-item';
import { aiCreateInvoice } from '../src/lib/actions/ai-create-invoice';
import { aiCreateItem } from '../src/lib/actions/ai-create-item';
import { aiUpdateInvoice } from '../src/lib/actions/ai-update-invoice';
import { createAJournalEntry } from '../src/lib/actions/create-a-journal-entry';
import { createCustomer } from '../src/lib/actions/create-customer';
import { findCustomer } from '../src/lib/actions/find-customer';
import { getAJournalEntry } from '../src/lib/actions/get-a-journal-entry';
import { getAnInvoice } from '../src/lib/actions/get-an-invoice';
import { getDraftInvoiceByCustomerName } from '../src/lib/actions/get-draft-invoice-by-customer-name';
import { listAccounts } from '../src/lib/actions/list-accounts';
import { listItems } from '../src/lib/actions/list-items';
import { listJournalEntries } from '../src/lib/actions/list-journal-entries';
import { publishInvoice } from '../src/lib/actions/publish-invoice';
import { updateAnInvoice } from '../src/lib/actions/update-an-invoice';
import { bokioBuilders } from '../src/lib/common/builders';
import { bokioClient } from '../src/lib/common/client';
import { itemDetailsProps, lineItemsProps } from '../src/lib/common/props';

const sendRequest = vi.fn();

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return { ...actual, httpClient: { sendRequest: (...args: unknown[]) => sendRequest(...args) } };
});

const AUTH = { companyId: 'comp-1', api_key: 'key-1' };
const BASE = 'https://api.bokio.se/v1/companies/comp-1';
const INVOICE_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const EXISTING = {
  id: INVOICE_ID,
  status: 'draft',
  type: 'invoice',
  invoiceNumber: null,
  totalAmount: 125,
  billingAddress: { line1: 'Old street' },
  customerRef: { id: '44444444-4444-4444-8444-444444444444', name: 'Old' },
  contactDetailRef: { id: 'old-contact' },
  deliveryAddress: { line1: 'Old dock' },
  invoiceDate: '2026-11-01',
  currency: 'EUR',
  currencyRate: 11.2,
  orderNumberReference: 'PO-1',
  taxReduction: null,
  lineItems: [{ id: 1, itemType: 'salesItem', description: 'Hours', itemRef: { id: ITEM_ID, description: 'Hours' } }],
};

function runAction({ action, propsValue }: RunActionParams): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue });
  return Reflect.apply(action.run, action, [{ ...base, auth: { type: 'CUSTOM_AUTH', props: AUTH } }]);
}

function ok(body: unknown) {
  return { status: 200, headers: {}, body };
}

function propertyContext() {
  const { server, project, flows, connections } = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  return { server, project, flows, connections };
}

function failWith({ status, responseBody }: { status: number; responseBody: unknown }) {
  sendRequest.mockRejectedValue(new HttpError(null, { status, responseBody }));
}

afterEach(() => {
  sendRequest.mockReset();
});

describe('customers', () => {
  it('sends a contact name given on its own', () => {
    expect(bokioBuilders.buildCustomerBody({ name: 'Acme', type: 'company', contactName: 'Eva Berg' })).toEqual({
      name: 'Acme',
      type: 'company',
      contactsDetails: [{ name: 'Eva Berg', isDefault: true }],
    });
  });

  it('sends the subdivision a GB address needs, and asks for it when missing', async () => {
    const address = { lin1: '1 High St', zipCode: 'E1 1AA', city: 'London', country: 'gb' };
    const propsValue = { customerName: 'Acme', type: 'company', ...address };
    await expect(runAction({ action: createCustomer, propsValue })).rejects.toThrow(/country subdivision/);
    expect(sendRequest).not.toHaveBeenCalled();
    sendRequest.mockResolvedValue(ok({ id: CUSTOMER_ID }));
    await runAction({ action: createCustomer, propsValue: { ...propsValue, countrySubdivision: 'eng' } });
    expect(sendRequest.mock.calls[0][0].method).toBe(HttpMethod.POST);
    expect(sendRequest.mock.calls[0][0].body.address).toEqual({
      line1: '1 High St',
      postalCode: 'E1 1AA',
      city: 'London',
      country: 'GB',
      countrySubdivision: 'ENG',
    });
  });

  it('refuses a half-set filter instead of listing every customer', async () => {
    await expect(runAction({ action: findCustomer, propsValue: { filterValue: 'Acme' } })).rejects.toThrow(/Filter Type/);
    await expect(runAction({ action: findCustomer, propsValue: { filterType: 'vatNumber' } })).rejects.toThrow(/Filter Value is empty/);
    await expect(runAction({ action: findCustomer, propsValue: { filterType: 'name', filterValue: '  ' } })).rejects.toThrow(/Filter Value is empty/);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('refuses an empty customer name and names both customers that share one', async () => {
    await expect(runAction({ action: getDraftInvoiceByCustomerName, propsValue: { customerName: ' ' } })).rejects.toThrow(/Customer Name is empty/);
    expect(sendRequest).not.toHaveBeenCalled();
    sendRequest.mockResolvedValue(ok({ items: [{ id: 'a', name: 'Acme' }, { id: 'b', name: 'Acme' }] }));
    await expect(runAction({ action: getDraftInvoiceByCustomerName, propsValue: { customerName: 'Acme' } })).rejects.toThrow(/ids: a, b/);
  });
});

describe('invoice updates', () => {
  it('keeps contact and address when the customer stays the same', () => {
    const changes = { customerId: EXISTING.customerRef.id, dueDate: '2026-12-31' };
    expect(bokioBuilders.mergeInvoiceForUpdate({ existing: EXISTING, changes })).toEqual({
      ...EXISTING,
      customerRef: { id: EXISTING.customerRef.id },
      dueDate: '2026-12-31',
    });
  });

  it('drops the previous customer contact and delivery address with a new customer', () => {
    const body = bokioBuilders.mergeInvoiceForUpdate({ existing: EXISTING, changes: { customerId: CUSTOMER_ID } });
    expect(body).toMatchObject({ customerRef: { id: CUSTOMER_ID } });
    expect(body).not.toHaveProperty('contactDetailRef');
    expect(body).not.toHaveProperty('deliveryAddress');
  });

  it('asks for a rate when the currency changes', async () => {
    sendRequest.mockResolvedValue(ok(EXISTING));
    const propsValue = { invoiceId: INVOICE_ID, currency: 'sek' };
    await expect(runAction({ action: aiUpdateInvoice, propsValue })).rejects.toThrow(/currency rate/);
    expect(sendRequest).toHaveBeenCalledTimes(1);
    await runAction({ action: aiUpdateInvoice, propsValue: { ...propsValue, currencyRate: 1 } });
    expect(sendRequest.mock.calls[2][0].body).toMatchObject({ currency: 'SEK', currencyRate: 1 });
  });

  it('keeps a line whose text differs from its saved item as written', () => {
    const line = { ...EXISTING.lineItems[0], description: 'Hours in May' };
    const body = bokioBuilders.mergeInvoiceForUpdate({
      existing: { ...EXISTING, lineItems: [line] },
      changes: { dueDate: '2026-12-31' },
    });
    expect(body['lineItems']).toEqual([{ id: 1, itemType: 'salesItem', description: 'Hours in May' }]);
  });

  it('fails when no field is given', () => {
    expect(() => bokioBuilders.mergeInvoiceForUpdate({ existing: EXISTING, changes: { dueDate: ' ' } })).toThrow(/Nothing to update/);
  });

  it('replaces all lines from JSON and corrects the old values', async () => {
    sendRequest.mockResolvedValue(ok(EXISTING));
    await runAction({
      action: updateAnInvoice,
      propsValue: {
        invoiceId: INVOICE_ID,
        lineItemsJson: '[{"itemType":"text","description":"Note"},{"itemType":"salesItem","productType":"service"}]',
      },
    });
    const put = sendRequest.mock.calls[1][0];
    expect(put.method).toBe(HttpMethod.PUT);
    expect(put.url).toBe(`${BASE}/invoices/${INVOICE_ID}`);
    expect(put.body.lineItems).toEqual([
      { itemType: 'descriptionOnlyItem', description: 'Note' },
      { itemType: 'salesItem', productType: 'services' },
    ]);
  });

  it('refuses line items that are not a filled JSON array', () => {
    expect(() => bokioBuilders.parseLineItemsJson('nope')).toThrow(/valid JSON/);
    expect(() => bokioBuilders.parseLineItemsJson('[]')).toThrow(/non-empty/);
    expect(bokioBuilders.parseLineItemsJson(' ')).toBeUndefined();
  });
});

describe('invoice lines and items', () => {
  it('needs only a quantity with a saved item', async () => {
    sendRequest.mockResolvedValue(ok({ id: 2 }));
    await runAction({
      action: addLineItemToInvoice,
      propsValue: { invoiceId: INVOICE_ID, itemType: 'salesItem', dynamicProps: { itemRefId: ITEM_ID, quantity: 3 } },
    });
    expect(sendRequest.mock.calls[0][0].method).toBe(HttpMethod.POST);
    expect(sendRequest.mock.calls[0][0].url).toBe(`${BASE}/invoices/${INVOICE_ID}/line-items`);
    expect(sendRequest.mock.calls[0][0].body).toEqual({ itemType: 'salesItem', quantity: 3, itemRef: { id: ITEM_ID } });
  });

  it('asks for a unit price without a saved item', () => {
    expect(() =>
      bokioBuilders.buildSalesLineItem({ itemType: 'salesItem', description: 'X', productType: 'goods', quantity: 1, taxRate: 25 })
    ).toThrow(/unit price/);
  });

  it('sends a custom unit and refuses a mismatched one', async () => {
    sendRequest.mockResolvedValue(ok({ id: 2 }));
    const line = { itemType: 'salesItem', description: 'Box', productType: 'goods', quantity: 1, unitPrice: 5, taxRate: 25 };
    await runAction({
      action: aiAddInvoiceLineItem,
      propsValue: { ...line, invoiceId: INVOICE_ID, unitType: 'custom', customUnitType: 'box' },
    });
    expect(sendRequest.mock.calls[0][0].body).toEqual({ ...line, unitType: 'custom', customUnitType: 'box' });
    expect(() => bokioBuilders.buildSalesLineItem({ ...line, unitType: 'custom' })).toThrow(/Custom unit is required/);
    expect(() => bokioBuilders.buildSalesLineItem({ ...line, unitType: 'hour', customUnitType: 'box' })).toThrow(/only be used/);
  });

  it('names an amount it cannot read', () => {
    expect(() =>
      bokioBuilders.buildSalesLineItem({ itemType: 'salesItem', itemId: ITEM_ID, quantity: 1, unitPrice: '125,50' })
    ).toThrow(/Unit price must be a number with a point/);
  });

  it('limits only sales item descriptions to 500 characters', async () => {
    const long = 'x'.repeat(501);
    expect(bokioBuilders.buildItemBody({ itemType: 'descriptionOnlyItem', description: long })).toEqual({
      itemType: 'descriptionOnlyItem',
      description: long,
    });
    await expect(runAction({ action: aiCreateItem, propsValue: { itemType: 'salesItem', description: long } })).rejects.toThrow(/500/);
  });

  it('treats a blank account number as not given', () => {
    const item = { itemType: 'salesItem', description: 'X', productType: 'goods', unitType: 'piece', unitPrice: 1, taxRate: 25 };
    expect(bokioBuilders.buildItemBody({ ...item, bookkeepingAccountNumber: '  ' })).toEqual(item);
  });

  it('requires a currency rate on a foreign agent invoice and sends it', async () => {
    const propsValue = { invoiceDate: '2026-11-22', itemType: 'descriptionOnlyItem', description: 'Note', currency: 'eur' };
    await expect(runAction({ action: aiCreateInvoice, propsValue })).rejects.toThrow(/currency rate/);
    expect(sendRequest).not.toHaveBeenCalled();
    sendRequest.mockResolvedValue(ok({ id: INVOICE_ID }));
    await runAction({ action: aiCreateInvoice, propsValue: { ...propsValue, currencyRate: 11.2 } });
    expect(sendRequest.mock.calls[0][0].body).toMatchObject({ currency: 'EUR', currencyRate: 11.2 });
  });

  it('requires the text of a description-only line in the form', async () => {
    const props = await lineItemsProps.props({ itemType: 'descriptionOnlyItem' }, propertyContext());
    expect(Object.keys(props)).toEqual(['description']);
    expect(props['description'].required).toBe(true);
  });

  it('keeps the sales fields while a mapped item type is still unknown', async () => {
    const line = await lineItemsProps.props({ itemType: '' }, propertyContext());
    expect(Object.keys(line)).toEqual(expect.arrayContaining(['quantity', 'unitPrice', 'taxRate', 'itemRefId']));
    const item = await itemDetailsProps.props({ itemType: '' }, propertyContext());
    expect(item['unitPrice'].required).toBe(false);
  });
});

describe('journal entries', () => {
  const date = '2026-11-22';

  it('accepts lines that balance below one cent', () => {
    const body = bokioBuilders.buildJournalBody({
      title: 'Split',
      date,
      lines: [{ account: 1930, debit: 100 }, { account: 3001, credit: 33.335 }, { account: 3002, credit: 33.335 }, { account: 3003, credit: 33.33 }],
    });
    expect(body['items']).toHaveLength(4);
  });

  it('refuses totals that differ below one cent', () => {
    expect(() =>
      bokioBuilders.buildJournalBody({ title: 'X', date, lines: [{ account: 1930, debit: 100.004 }, { account: 3001, credit: 100 }] })
    ).toThrow(/Debits \(100.004\) must equal credits \(100\)/);
  });

  it('names an amount it cannot read, also next to a valid one', () => {
    expect(() => bokioBuilders.parseJournalLines([{ account: 1930, debit: '125,50' }, { account: 3001, credit: 1 }])).toThrow(
      /Line 1: debit must be a number/
    );
    expect(() => bokioBuilders.parseJournalLines([{ account: 1930, debit: '1 000', credit: 100 }, { account: 3001, debit: 100 }])).toThrow(
      /Line 1: debit must be a number/
    );
  });

  it('keeps an explicit zero line and refuses a line with no or two amounts', () => {
    expect(bokioBuilders.parseJournalLines([{ account: 2611, credit: 0 }, { account: 1930, debit: 5 }])[0]).toEqual({
      account: 2611,
      debit: 0,
      credit: 0,
    });
    expect(() => bokioBuilders.parseJournalLines([{ account: 1 }, { account: 2, debit: 5 }])).toThrow(/Line 1: set either/);
    expect(() => bokioBuilders.parseJournalLines([{ account: 1, debit: 5, credit: 5 }, { account: 2, debit: 5 }])).toThrow(/Line 1: set either/);
  });

  it('posts a form entry and refuses one without a title', async () => {
    const lines = [{ account: 1930, debit: 5 }, { account: 3001, credit: 5 }];
    await expect(runAction({ action: createAJournalEntry, propsValue: { title: ' ', date, items: lines } })).rejects.toThrow(/Title is required/);
    expect(sendRequest).not.toHaveBeenCalled();
    sendRequest.mockResolvedValue(ok({ id: 'j' }));
    await runAction({
      action: createAJournalEntry,
      propsValue: { title: 'Sale', date, items: lines },
    });
    expect(sendRequest.mock.calls[0][0].method).toBe(HttpMethod.POST);
    expect(sendRequest.mock.calls[0][0].body).toEqual({
      title: 'Sale',
      date,
      items: [{ account: 1930, debit: 5, credit: 0 }, { account: 3001, debit: 0, credit: 5 }],
    });
  });

  it('says that two lines are needed', async () => {
    await expect(
      runAction({ action: createAJournalEntry, propsValue: { title: 'Sale', date, items: [{ account: 1930, debit: 5 }] } })
    ).rejects.toThrow('A journal entry needs at least two lines.');
  });
});

describe('dates', () => {
  it('takes the day of a date-time and treats blanks as not given', () => {
    expect(bokioBuilders.requireDate({ value: '2026-08-04T09:00:00.000Z', field: 'Date' })).toBe('2026-08-04');
    expect(bokioBuilders.optionalDate({ value: '  ', field: 'Date' })).toBeUndefined();
    expect(() => bokioBuilders.requireDate({ value: '2026-08-04x', field: 'Date' })).toThrow(/YYYY-MM-DD/);
  });
});

describe('reads', () => {
  it('gets one invoice and one journal entry', async () => {
    sendRequest.mockResolvedValue(ok({ id: 'x' }));
    await runAction({ action: getAnInvoice, propsValue: { invoiceId: INVOICE_ID } });
    await runAction({ action: getAJournalEntry, propsValue: { journalEntryId: ITEM_ID } });
    expect(sendRequest.mock.calls.map(([request]) => `${request.method} ${request.url}`)).toEqual([
      `GET ${BASE}/invoices/${INVOICE_ID}`,
      `GET ${BASE}/journal-entries/${ITEM_ID}`,
    ]);
  });

  it('filters items by text and journal entries by date range', async () => {
    sendRequest.mockResolvedValue(ok({ items: [], totalItems: 0, totalPages: 0, currentPage: 1 }));
    await runAction({ action: listItems, propsValue: { descriptionContains: 'Hour' } });
    await runAction({ action: listJournalEntries, propsValue: { dateFrom: '2026-01-01', dateTo: '2026-01-31', page: 2 } });
    expect(sendRequest.mock.calls[0][0].queryParams).toEqual({ query: 'description~Hour' });
    expect(sendRequest.mock.calls[1][0].queryParams).toEqual({ page: '2', query: 'date>=2026-01-01&&date<=2026-01-31' });
  });

  it('filters accounts by one of the two types Bokio has', async () => {
    const base = { account: 1930, name: 'Bank', accountType: 'basePlanAccount' };
    const custom = { account: 8001, name: 'Mine', accountType: 'customAccount' };
    sendRequest.mockResolvedValue(ok([base, custom]));
    const result = await runAction({ action: listAccounts, propsValue: { accountType: 'customAccount' } });
    expect(result).toMatchObject({ items: [custom], totalMatched: 1 });
  });

  it('skips a filter value that is only spaces', () => {
    expect(bokioClient.buildFilter([{ field: 'name', operator: '==', value: '  ' }])).toBe('');
  });
});

describe('error text', () => {
  const publish = { action: publishInvoice, propsValue: { invoiceId: INVOICE_ID } };

  it('reads the wrapped error format with its inner code', async () => {
    failWith({ status: 400, responseBody: { error: { code: 'validation-error', innerCode: 'period-locked', message: 'The period is locked' } } });
    await expect(runAction(publish)).rejects.toThrow(
      'Bokio publish invoice failed (HTTP 400, validation-error): The period is locked; reason: period-locked'
    );
  });

  it('says a repeated message once', async () => {
    failWith({ status: 400, responseBody: { message: 'Bad filter', errors: [{ field: 'query', message: 'Bad filter' }] } });
    await expect(runAction(publish)).rejects.toThrow(/: query: Bad filter$/);
  });

  it('leaves web pages out and warns that a failed write may have been applied', async () => {
    failWith({ status: 504, responseBody: '<html><body>504</body></html>' });
    await expect(runAction(publish)).rejects.toThrow(
      'Bokio publish invoice failed (HTTP 504): unexpected response. The request may still have been applied in Bokio; check before retrying.'
    );
    await expect(runAction({ action: getAnInvoice, propsValue: { invoiceId: INVOICE_ID } })).rejects.toThrow(/unexpected response\.$/);
  });

  it('names the network cause and the time limit', async () => {
    const cause = Object.assign(new Error('getaddrinfo ENOTFOUND api.bokio.se'), { code: 'ENOTFOUND' });
    sendRequest.mockRejectedValueOnce(new TypeError('fetch failed', { cause }));
    await expect(runAction(publish)).rejects.toThrow(/fetch failed: ENOTFOUND/);
    sendRequest.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expect(runAction(publish)).rejects.toThrow(/no answer within 60 seconds/);
  });

  it('exposes the status, limits the wait and keeps the body out of the log', async () => {
    failWith({ status: 401, responseBody: {} });
    await expect(runAction(publish)).rejects.toMatchObject({ status: 401 });
    expect(sendRequest.mock.calls[0][0]).toMatchObject({ timeout: 60000, redactBodyInErrors: true });
  });
});

type RunActionParams = {
  action: { run: (ctx: never) => Promise<unknown> };
  propsValue: Record<string, unknown>;
};
