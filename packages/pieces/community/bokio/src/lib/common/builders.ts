import { bokioClient } from './client';

function requireDate({ value, field }: { value: unknown; field: string }): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  const dateTime = DATE_TIME_PATTERN.exec(raw);
  const text = dateTime ? raw.slice(0, 10) : raw;
  if (!DATE_PATTERN.test(text)) {
    throw new Error(`${field} must be a date in YYYY-MM-DD format (got "${String(value ?? '')}").`);
  }
  const parsed = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    throw new Error(`${field} is not a valid calendar date: "${text}".`);
  }
  return dateTime?.[1] ? swedishDay({ value: raw, field }) : text;
}

function swedishDay({ value, field }: { value: string; field: string }): string {
  if (DAY_BOUNDARY_PATTERN.test(value)) {
    return value.slice(0, 10);
  }
  const moment = new Date(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  if (Number.isNaN(moment.getTime())) {
    throw new Error(`${field} is not a valid date and time: "${value}".`);
  }
  return moment.toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });
}

function optionalDate({ value, field }: { value: unknown; field: string }): string | undefined {
  if (optionalText(value) === undefined) {
    return undefined;
  }
  return requireDate({ value, field });
}

function requireUuid({ value, kind }: { value: unknown; kind: IdKind }): string {
  const text = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
  if (!UUID_PATTERN.test(text)) {
    throw new Error(`${ID_HINTS[kind].label} must be a Bokio UUID (got "${text}"). ${ID_HINTS[kind].hint}`);
  }
  return text.toLowerCase();
}

function optionalUuid({ value, kind }: { value: unknown; kind: IdKind }): string | undefined {
  return optionalText(value) === undefined ? undefined : requireUuid({ value, kind });
}

function optionalText(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

function requireNumber({ value, field }: { value: unknown; field: string }): number {
  const parsed = optionalNumber({ value, field });
  if (parsed === undefined) {
    throw new Error(`${field} is required and must be a number.`);
  }
  return parsed;
}

function optionalNumber({ value, field }: { value: unknown; field: string }): number | undefined {
  if (optionalText(value) === undefined) {
    return undefined;
  }
  const parsed = bokioClient.toOptionalNumber(value);
  if (parsed === undefined) {
    throw new Error(
      `${field} must be a number with a point as decimal separator, for example 125.50 (got "${String(value)}").`
    );
  }
  return parsed;
}

function optionalInteger({ value, field }: { value: unknown; field: string }): number | undefined {
  if (optionalText(value) === undefined) {
    return undefined;
  }
  const parsed = bokioClient.toOptionalNumber(value);
  if (parsed === undefined || !Number.isInteger(parsed)) {
    throw new Error(`${field} must be a whole number (got "${String(value)}").`);
  }
  return parsed;
}

function normalizeItemType(value: unknown): ItemType {
  const text = optionalText(value);
  if (text === 'salesItem') {
    return 'salesItem';
  }
  if (text === 'descriptionOnlyItem' || text === 'text') {
    return 'descriptionOnlyItem';
  }
  throw new Error(`Item type must be "salesItem" or "descriptionOnlyItem" (got "${String(value ?? '')}").`);
}

function normalizeProductType(value: unknown): ProductType | undefined {
  const text = optionalText(value);
  if (text === undefined) {
    return undefined;
  }
  if (text === 'goods') {
    return 'goods';
  }
  if (text === 'services' || text === 'service') {
    return 'services';
  }
  throw new Error(`Product type must be "goods" or "services" (got "${String(value)}").`);
}

function buildUnit({ unitType, customUnitType }: { unitType?: unknown; customUnitType?: unknown }): BokioUnit {
  const unit = optionalText(unitType);
  const customUnit = optionalText(customUnitType);
  if (customUnit === undefined) {
    if (unit === 'custom') {
      throw new Error('Custom unit is required when the unit type is Custom.');
    }
    return unit ? { unitType: unit } : {};
  }
  if (unit !== undefined && unit !== 'custom') {
    throw new Error('Custom unit can only be used when the unit type is Custom.');
  }
  if (customUnit.length > 25) {
    throw new Error('Custom unit must be at most 25 characters.');
  }
  return { unitType: 'custom', customUnitType: customUnit };
}

function buildSalesLineItem(input: LineItemInput): BokioLineItem {
  const itemType = normalizeItemType(input.itemType);
  const description = optionalText(input.description);
  if (itemType === 'descriptionOnlyItem') {
    if (!description) {
      throw new Error('Description is required for a description-only line.');
    }
    return { itemType, description };
  }
  const itemId = optionalUuid({ value: input.itemId, kind: 'item' });
  const productType = normalizeProductType(input.productType);
  const unit = buildUnit(input);
  const taxRate = optionalNumber({ value: input.taxRate, field: 'Tax rate' });
  const unitPrice = optionalNumber({ value: input.unitPrice, field: 'Unit price' });
  const bookkeepingAccountNumber = optionalInteger({
    value: input.bookkeepingAccountNumber,
    field: 'Bookkeeping account number',
  });
  if (!itemId) {
    const missing = [
      description ? undefined : 'description',
      productType ? undefined : 'product type',
      unitPrice === undefined ? 'unit price' : undefined,
      taxRate === undefined ? 'tax rate' : undefined,
    ].filter((entry): entry is string => entry !== undefined);
    if (missing.length > 0) {
      throw new Error(
        `A sales line without a saved item ID needs: ${missing.join(', ')}.`
      );
    }
  }
  return {
    itemType,
    quantity: requireNumber({ value: input.quantity, field: 'Quantity' }),
    ...(unitPrice !== undefined ? { unitPrice } : {}),
    ...(description ? { description } : {}),
    ...(productType ? { productType } : {}),
    ...unit,
    ...(taxRate !== undefined ? { taxRate } : {}),
    ...(bookkeepingAccountNumber !== undefined ? { bookkeepingAccountNumber } : {}),
    ...(itemId ? { itemRef: { id: itemId } } : {}),
  };
}

function buildInvoiceBody(input: InvoiceInput): Record<string, unknown> {
  const customerId = optionalUuid({ value: input.customerId, kind: 'customer' });
  const dueDate = optionalDate({ value: input.dueDate, field: 'Due date' });
  const currency = optionalText(input.currency);
  const currencyRate = optionalNumber({ value: input.currencyRate, field: 'Currency rate' });
  const orderNumberReference = optionalText(input.orderNumberReference);
  if (currency && currency.toUpperCase() !== 'SEK' && currencyRate === undefined) {
    throw new Error(missingRateMessage(currency.toUpperCase()));
  }
  if (!currency && currencyRate !== undefined && currencyRate !== 1) {
    throw new Error('A currency rate also needs a currency, for example EUR.');
  }
  return {
    type: 'invoice',
    invoiceDate: requireDate({ value: input.invoiceDate, field: 'Invoice date' }),
    ...(dueDate ? { dueDate } : {}),
    ...(customerId ? { customerRef: { id: customerId } } : {}),
    ...(currency ? { currency: currency.toUpperCase() } : {}),
    ...(currencyRate !== undefined ? { currencyRate } : {}),
    ...(orderNumberReference ? { orderNumberReference } : {}),
    lineItems: input.lineItems,
  };
}

function missingRateMessage(currency: string): string {
  return `Currency ${currency} also needs a currency rate (use 1 for the company's own currency).`;
}

function buildItemBody(input: ItemInput): Record<string, unknown> {
  const itemType = normalizeItemType(input.itemType);
  const description = optionalText(input.description);
  if (!description) {
    throw new Error('Description is required.');
  }
  if (itemType === 'descriptionOnlyItem') {
    return { itemType, description };
  }
  if (description.length > 500) {
    throw new Error('Description must be at most 500 characters.');
  }
  const productType = normalizeProductType(input.productType);
  const unit = buildUnit(input);
  const taxRate = optionalNumber({ value: input.taxRate, field: 'Tax rate' });
  const missing = [
    productType ? undefined : 'product type',
    unit.unitType ? undefined : 'unit type',
    taxRate === undefined ? 'tax rate' : undefined,
  ].filter((entry): entry is string => entry !== undefined);
  if (missing.length > 0) {
    throw new Error(`A sales item needs: ${missing.join(', ')}.`);
  }
  const bookkeepingAccountNumber = optionalInteger({
    value: input.bookkeepingAccountNumber,
    field: 'Bookkeeping account number',
  });
  return {
    itemType,
    description,
    productType,
    ...unit,
    unitPrice: requireNumber({ value: input.unitPrice, field: 'Unit price' }),
    taxRate,
    ...(bookkeepingAccountNumber !== undefined ? { bookkeepingAccountNumber } : {}),
  };
}

function buildCustomerBody(input: CustomerInput): Record<string, unknown> {
  const name = optionalText(input.name);
  if (!name) {
    throw new Error('Customer name is required.');
  }
  if (input.type !== 'company' && input.type !== 'private') {
    throw new Error('Customer type must be "company" or "private".');
  }
  const email = optionalText(input.email);
  const phone = optionalText(input.phone);
  const contactName = optionalText(input.contactName);
  const line1 = optionalText(input.line1);
  const line2 = optionalText(input.line2);
  const postalCode = optionalText(input.postalCode);
  const city = optionalText(input.city);
  const country = optionalText(input.country)?.toUpperCase();
  const countrySubdivision = optionalText(input.countrySubdivision)?.toUpperCase();
  const anyAddress = [line1, line2, postalCode, city, country, countrySubdivision].some((v) => v !== undefined);
  if (anyAddress) {
    const missing = [
      line1 ? undefined : 'address line 1',
      postalCode ? undefined : 'zip code',
      city ? undefined : 'city',
      country ? undefined : 'country',
    ].filter((entry): entry is string => entry !== undefined);
    if (missing.length > 0) {
      throw new Error(`An address needs all of: ${missing.join(', ')}.`);
    }
    if (country && !/^[A-Z]{2}$/.test(country)) {
      throw new Error('Country must be a two-letter ISO 3166-1 code, for example SE.');
    }
    if (country === 'GB' && !countrySubdivision) {
      throw new Error('A United Kingdom address needs a country subdivision: ENG, SCT, WLS or NIR.');
    }
  }
  const language = optionalText(input.language);
  if (language && language !== 'sv' && language !== 'en') {
    throw new Error('Language must be "sv" or "en".');
  }
  const vatNumber = optionalText(input.vatNumber);
  const orgNumber = optionalText(input.orgNumber);
  const customerNumber = optionalText(input.customerNumber);
  const paymentTerms = optionalText(input.paymentTerms);
  return {
    name,
    type: input.type,
    ...(vatNumber ? { vatNumber } : {}),
    ...(orgNumber ? { orgNumber } : {}),
    ...(customerNumber ? { customerNumber } : {}),
    ...(paymentTerms ? { paymentTerms } : {}),
    ...(language ? { language } : {}),
    ...(email || phone || contactName
      ? {
          contactsDetails: [
            {
              name: contactName ?? name,
              ...(email ? { email } : {}),
              ...(phone ? { phone } : {}),
              isDefault: true,
            },
          ],
        }
      : {}),
    ...(anyAddress
      ? {
          address: {
            line1,
            ...(line2 ? { line2 } : {}),
            postalCode,
            city,
            country,
            ...(countrySubdivision ? { countrySubdivision } : {}),
          },
        }
      : {}),
  };
}

function parseJournalLines(raw: unknown): JournalLine[] {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(LINES_SHAPE_MESSAGE);
    }
  }
  if (!Array.isArray(parsed)) {
    throw new Error(LINES_SHAPE_MESSAGE);
  }
  if (parsed.length < 2) {
    throw new Error('A journal entry needs at least two lines.');
  }
  return parsed.map((entry, index) => {
    const label = `Line ${index + 1}`;
    if (!bokioClient.isRecord(entry)) {
      throw new Error(`${label} must be an object with account and debit or credit.`);
    }
    const account = bokioClient.toOptionalNumber(entry['account']);
    if (account === undefined || !Number.isInteger(account) || account <= 0) {
      throw new Error(`${label}: account must be a positive whole account number, for example 1930.`);
    }
    const debitInput = optionalNumber({ value: entry['debit'], field: `${label}: debit` });
    const creditInput = optionalNumber({ value: entry['credit'], field: `${label}: credit` });
    const debit = debitInput ?? 0;
    const credit = creditInput ?? 0;
    if (debit < 0 || credit < 0) {
      throw new Error(`${label}: debit and credit cannot be negative.`);
    }
    if ((debitInput === undefined && creditInput === undefined) || (debit > 0 && credit > 0)) {
      throw new Error(`${label}: set either a debit or a credit amount.`);
    }
    return { account, debit, credit };
  });
}

function buildJournalBody(input: JournalInput): Record<string, unknown> {
  const title = optionalText(input.title);
  if (!title) {
    throw new Error('Title is required for a journal entry.');
  }
  const items = parseJournalLines(input.lines);
  const debits = roundTotal(items.reduce((sum, line) => sum + line.debit, 0));
  const credits = roundTotal(items.reduce((sum, line) => sum + line.credit, 0));
  if (debits !== credits) {
    throw new Error(`Debits (${debits}) must equal credits (${credits}).`);
  }
  if (debits === 0) {
    throw new Error('A journal entry needs an amount above 0.');
  }
  return {
    title,
    date: requireDate({ value: input.date, field: 'Date' }),
    items,
  };
}

function roundTotal(total: number): number {
  return Number(total.toFixed(4));
}

function customerIdOf(invoice: Record<string, unknown>): unknown {
  const customer = invoice['customerRef'];
  return bokioClient.isRecord(customer) ? optionalText(customer['id'])?.toLowerCase() : undefined;
}

function keepLineAsWritten(line: unknown): unknown {
  if (!bokioClient.isRecord(line)) {
    return line;
  }
  const needed = line['itemType'] === 'descriptionOnlyItem' ? ['description'] : SALES_LINE_VALUES;
  if (needed.some((key) => optionalText(line[key]) === undefined)) {
    return line;
  }
  return omitKeys({ record: line, keys: ['itemRef'] });
}

function omitKeys({ record, keys }: { record: Record<string, unknown>; keys: string[] }): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));
}

function mergeInvoiceForUpdate({
  existing,
  changes,
}: {
  existing: unknown;
  changes: InvoiceChanges;
}): Record<string, unknown> {
  if (!bokioClient.isRecord(existing)) {
    throw new Error('Bokio returned an unexpected invoice payload; nothing was updated.');
  }
  if (existing['status'] !== undefined && existing['status'] !== 'draft') {
    throw new Error(`Only draft invoices can be updated; this invoice is "${String(existing['status'])}".`);
  }
  const customerId = optionalUuid({ value: changes.customerId, kind: 'customer' });
  const invoiceDate = optionalDate({ value: changes.invoiceDate, field: 'Invoice date' });
  const dueDate = optionalDate({ value: changes.dueDate, field: 'Due date' });
  const currency = optionalText(changes.currency)?.toUpperCase();
  const currencyRate = optionalNumber({ value: changes.currencyRate, field: 'Currency rate' });
  const orderNumberReference = optionalText(changes.orderNumberReference);
  const given = [customerId, invoiceDate, dueDate, currency, currencyRate, orderNumberReference, changes.lineItems];
  if (given.every((value) => value === undefined)) {
    throw new Error('Nothing to update: fill in at least one field to change.');
  }
  if (currency && currency !== existing['currency'] && currencyRate === undefined) {
    throw new Error(missingRateMessage(currency));
  }
  const savedCustomerId = customerIdOf(existing);
  const customerChanged = customerId !== undefined && savedCustomerId !== undefined && customerId !== savedCustomerId;
  if (customerChanged && bokioClient.isRecord(existing['taxReduction'])) {
    throw new Error(
      'This draft has a tax reduction for its current customer. Change the customer in Bokio, or create a new invoice.'
    );
  }
  const kept = omitKeys({
    record: existing,
    keys: customerChanged ? CUSTOMER_BOUND_FIELDS : [],
  });
  const existingLines = existing['lineItems'];
  return {
    ...kept,
    ...(Array.isArray(existingLines) ? { lineItems: existingLines.map(keepLineAsWritten) } : {}),
    ...(customerId ? { customerRef: { id: customerId } } : {}),
    ...(invoiceDate ? { invoiceDate } : {}),
    ...(dueDate ? { dueDate } : {}),
    ...(currency ? { currency } : {}),
    ...(currencyRate !== undefined ? { currencyRate } : {}),
    ...(orderNumberReference ? { orderNumberReference } : {}),
    ...(changes.lineItems !== undefined ? { lineItems: changes.lineItems } : {}),
  };
}

function parseLineItemsJson(raw: unknown): unknown[] | undefined {
  const text = optionalText(raw);
  if (!text) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Line items must be valid JSON (an array of Bokio line items).');
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Line items must be a non-empty JSON array.');
  }
  return parsed.map((entry) => {
    const line = correctOldLineValues(entry);
    return bokioClient.isRecord(line) && optionalText(line['id']) !== undefined ? keepLineAsWritten(line) : line;
  });
}

function correctOldLineValues(line: unknown): unknown {
  if (!bokioClient.isRecord(line)) {
    return line;
  }
  return {
    ...line,
    ...(line['itemType'] === 'text' ? { itemType: 'descriptionOnlyItem' } : {}),
    ...(line['productType'] === 'service' ? { productType: 'services' } : {}),
  };
}

const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const ID_HINTS: Record<IdKind, { label: string; hint: string }> = {
  customer: { label: 'Customer ID', hint: 'Get it from Find Customer.' },
  invoice: { label: 'Invoice ID', hint: 'Get it from List Invoices.' },
  item: { label: 'Saved item ID', hint: 'Get it from List Items.' },
  journalEntry: { label: 'Journal entry ID', hint: 'Get it from List Journal Entries.' },
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

const DAY_BOUNDARY_PATTERN = /T(?:00:00(?::00(?:\.0+)?)?|23:59(?::\d{2}(?:\.\d+)?)?)(?:Z|[+-]\d{2}:?\d{2})$/;

const CUSTOMER_BOUND_FIELDS = ['contactDetailRef', 'deliveryAddress', 'buyerReference', 'contractReference'];

const SALES_LINE_VALUES = ['description', 'productType', 'unitPrice', 'taxRate'];

const LINES_SHAPE_MESSAGE =
  'Lines must be a JSON array, for example [{"account":1930,"debit":100},{"account":3001,"credit":100}].';

export const bokioBuilders = {
  requireDate,
  optionalDate,
  optionalText,
  requireUuid,
  optionalUuid,
  buildSalesLineItem,
  buildInvoiceBody,
  buildItemBody,
  buildCustomerBody,
  buildJournalBody,
  parseJournalLines,
  mergeInvoiceForUpdate,
  parseLineItemsJson,
};

export type IdKind = 'customer' | 'invoice' | 'item' | 'journalEntry';
export type ItemType = 'salesItem' | 'descriptionOnlyItem';
export type ProductType = 'goods' | 'services';

export type BokioUnit = {
  unitType?: string;
  customUnitType?: string;
};

export type BokioLineItem = BokioUnit & {
  itemType: ItemType;
  description?: string;
  productType?: ProductType;
  quantity?: number;
  unitPrice?: number;
  taxRate?: number;
  bookkeepingAccountNumber?: number;
  itemRef?: { id: string };
};

export type LineItemInput = {
  itemType: unknown;
  description?: unknown;
  itemId?: unknown;
  productType?: unknown;
  unitType?: unknown;
  customUnitType?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  taxRate?: unknown;
  bookkeepingAccountNumber?: unknown;
};

export type InvoiceInput = {
  invoiceDate: unknown;
  dueDate?: unknown;
  customerId?: unknown;
  currency?: unknown;
  currencyRate?: unknown;
  orderNumberReference?: unknown;
  lineItems: BokioLineItem[];
};

export type InvoiceChanges = {
  customerId?: unknown;
  invoiceDate?: unknown;
  dueDate?: unknown;
  currency?: unknown;
  currencyRate?: unknown;
  orderNumberReference?: unknown;
  lineItems?: unknown[];
};

export type ItemInput = {
  itemType: unknown;
  description?: unknown;
  productType?: unknown;
  unitType?: unknown;
  customUnitType?: unknown;
  unitPrice?: unknown;
  taxRate?: unknown;
  bookkeepingAccountNumber?: unknown;
};

export type CustomerInput = {
  name: unknown;
  type: unknown;
  vatNumber?: unknown;
  orgNumber?: unknown;
  customerNumber?: unknown;
  paymentTerms?: unknown;
  language?: unknown;
  contactName?: unknown;
  email?: unknown;
  phone?: unknown;
  line1?: unknown;
  line2?: unknown;
  postalCode?: unknown;
  city?: unknown;
  country?: unknown;
  countrySubdivision?: unknown;
};

export type JournalInput = {
  title: unknown;
  date: unknown;
  lines: unknown;
};

export type JournalLine = {
  account: number;
  debit: number;
  credit: number;
};
