import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const tagFields: OutputSchemaField[] = [
  { key: 'tagId', label: 'Tag ID' },
  { key: 'tagName', label: 'Tag Name' },
  { key: 'tagGroupId', label: 'Tag Group ID' },
  { key: 'tagGroupName', label: 'Tag Group Name' },
  { key: 'weight', label: 'Tag Weight', format: 'number' },
];

const lineItemFields: OutputSchemaField[] = [
  { key: 'id', label: 'Line Item ID' },
  { key: 'itemType', label: 'Item Type' },
  { key: 'description', label: 'Description' },
  { key: 'productType', label: 'Product Type' },
  { key: 'unitType', label: 'Unit Type' },
  { key: 'customUnitType', label: 'Custom Unit' },
  { key: 'quantity', label: 'Quantity', format: 'number' },
  { key: 'unitPrice', label: 'Unit Price', format: 'number' },
  { key: 'taxRate', label: 'Tax Rate (%)', format: 'number' },
  { key: 'bookkeepingAccountNumber', label: 'Bookkeeping Account Number' },
  { key: 'reverseChargeType', label: 'Reverse Charge Type' },
  {
    key: 'taxReduction',
    label: 'Tax Reduction',
    children: [
      { key: 'taxReductionType', label: 'Tax Reduction Type' },
      { key: 'jobType', label: 'Job Type' },
    ],
  },
  {
    key: 'projectRef',
    label: 'Project',
    children: [
      { key: 'id', label: 'Project ID' },
      { key: 'projectName', label: 'Project Name' },
      { key: 'projectNumber', label: 'Project Number' },
    ],
  },
  {
    key: 'costCenterRef',
    label: 'Cost Center',
    children: [
      { key: 'tagId', label: 'Cost Center Tag ID' },
      { key: 'tagName', label: 'Cost Center Name' },
    ],
  },
  {
    key: 'discount',
    label: 'Discount',
    children: [
      { key: 'type', label: 'Discount Type' },
      { key: 'value', label: 'Discount Value', format: 'number' },
    ],
  },
  {
    key: 'itemRef',
    label: 'Item Reference',
    children: [
      { key: 'id', label: 'Item ID' },
      { key: 'description', label: 'Saved Item Description' },
    ],
  },
];

const addressFields: OutputSchemaField[] = [
  { key: 'line1', label: 'Line 1' },
  { key: 'line2', label: 'Line 2' },
  { key: 'postalCode', label: 'Postal Code' },
  { key: 'city', label: 'City' },
  { key: 'country', label: 'Country' },
  { key: 'countrySubdivision', label: 'Country Subdivision' },
];

const invoiceFields: OutputSchemaField[] = [
  { key: 'id', label: 'Invoice ID' },
  { key: 'invoiceNumber', label: 'Invoice Number' },
  { key: 'type', label: 'Type' },
  { key: 'status', label: 'Status' },
  {
    key: 'customerRef',
    label: 'Customer',
    children: [
      { key: 'id', label: 'Customer ID' },
      { key: 'name', label: 'Customer Name' },
      { key: 'customerNumber', label: 'Customer Number' },
    ],
  },
  {
    key: 'contactDetailRef',
    label: 'Contact',
    children: [
      { key: 'id', label: 'Contact ID' },
      { key: 'email', label: 'Contact Email', format: 'email' },
      { key: 'phone', label: 'Contact Phone' },
    ],
  },
  { key: 'invoiceDate', label: 'Invoice Date', format: 'date' },
  { key: 'dueDate', label: 'Due Date', format: 'date' },
  { key: 'currency', label: 'Currency' },
  { key: 'currencyRate', label: 'Currency Rate', format: 'number' },
  { key: 'orderNumberReference', label: 'Order Number Reference' },
  { key: 'projectReference', label: 'Project Reference' },
  { key: 'buyerReference', label: 'Buyer Reference' },
  { key: 'contractReference', label: 'Contract Reference' },
  { key: 'paymentReference', label: 'Payment Reference (OCR)' },
  { key: 'publishedDateTime', label: 'Published At', format: 'datetime' },
  { key: 'totalAmount', label: 'Total Amount', format: 'number' },
  { key: 'totalTax', label: 'Total Tax', format: 'number' },
  { key: 'paidAmount', label: 'Paid Amount', format: 'number' },
  {
    key: 'taxReduction',
    label: 'Tax Reduction',
    children: [
      { key: 'type', label: 'Tax Reduction Type' },
      { key: 'description', label: 'Work Description' },
      { key: 'deductionAmount', label: 'Deduction Amount', format: 'number' },
      { key: 'status', label: 'Deduction Status' },
      {
        key: 'deductionPeople',
        label: 'Deduction People',
        labelKey: 'personalNumber',
        listItems: [
          { key: 'personalNumber', label: 'Personal Number' },
          { key: 'deductionAmount', label: 'Deduction per Person', format: 'number' },
        ],
      },
      { key: 'propertyType', label: 'Property Type' },
      { key: 'realEstateNumber', label: 'Real Estate Number' },
      { key: 'tenantOrgNumber', label: 'Housing Association Number' },
      { key: 'apartmentNumber', label: 'Apartment Number' },
    ],
  },
  { key: 'totalRoundingEnabled', label: 'Total Rounding', format: 'boolean' },
  {
    key: 'lineItems',
    label: 'Line Items',
    labelKey: 'description',
    listItems: lineItemFields,
  },
  { key: 'billingAddress', label: 'Billing Address', children: addressFields },
  { key: 'deliveryAddress', label: 'Delivery Address', children: addressFields },
  {
    key: 'attachmentRefs',
    label: 'Attachments',
    labelKey: 'name',
    listItems: [
      { key: 'id', label: 'Attachment ID' },
      { key: 'name', label: 'Attachment Name' },
    ],
  },
  {
    key: 'journalEntryRef',
    label: 'Journal Entry',
    children: [{ key: 'id', label: 'Journal Entry ID' }],
  },
  {
    key: 'creditNoteRefs',
    label: 'Credit Notes',
    labelKey: 'id',
    listItems: [{ key: 'id', label: 'Credit Note ID' }],
  },
  { key: 'metadata', label: 'Metadata' },
];

const customerFields: OutputSchemaField[] = [
  { key: 'id', label: 'Customer ID' },
  { key: 'name', label: 'Name' },
  { key: 'type', label: 'Type' },
  { key: 'customerNumber', label: 'Customer Number' },
  { key: 'vatNumber', label: 'VAT Number' },
  { key: 'orgNumber', label: 'Organization Number' },
  { key: 'paymentTerms', label: 'Payment Terms' },
  { key: 'language', label: 'Language' },
  {
    key: 'contactsDetails',
    label: 'Contacts',
    labelKey: 'name',
    listItems: [
      { key: 'id', label: 'Contact ID' },
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email', format: 'email' },
      { key: 'phone', label: 'Phone' },
      { key: 'isDefault', label: 'Default', format: 'boolean' },
    ],
  },
  {
    key: 'address',
    label: 'Address',
    children: addressFields,
  },
  { key: 'constructionReverseChargeEnabled', label: 'Construction Reverse Charge', format: 'boolean' },
  { key: 'modifiedDateTime', label: 'Last Modified', format: 'datetime' },
];

const itemFields: OutputSchemaField[] = [
  { key: 'id', label: 'Item ID' },
  { key: 'itemType', label: 'Item Type' },
  { key: 'description', label: 'Description' },
  { key: 'productType', label: 'Product Type' },
  { key: 'unitType', label: 'Unit Type' },
  { key: 'customUnitType', label: 'Custom Unit' },
  { key: 'unitPrice', label: 'Unit Price', format: 'number' },
  { key: 'taxRate', label: 'Tax Rate (%)', format: 'number' },
  { key: 'bookkeepingAccountNumber', label: 'Bookkeeping Account Number' },
];

const journalEntryFields: OutputSchemaField[] = [
  { key: 'id', label: 'Journal Entry ID' },
  { key: 'journalEntryNumber', label: 'Journal Entry Number' },
  { key: 'title', label: 'Title' },
  { key: 'date', label: 'Date', format: 'date' },
  { key: 'reversingJournalEntryId', label: 'Reversing Journal Entry ID' },
  { key: 'reversedByJournalEntryId', label: 'Reversed By Journal Entry ID' },
  {
    key: 'uploadRef',
    label: 'Upload',
    children: [{ key: 'id', label: 'Upload ID' }],
  },
  { key: 'tags', label: 'Tags', labelKey: 'tagName', listItems: tagFields },
  {
    key: 'items',
    label: 'Lines',
    labelKey: 'account',
    listItems: [
      { key: 'id', label: 'Line ID' },
      { key: 'account', label: 'Account' },
      { key: 'debit', label: 'Debit', format: 'number' },
      { key: 'credit', label: 'Credit', format: 'number' },
      { key: 'tags', label: 'Tags', labelKey: 'tagName', listItems: tagFields },
    ],
  },
];

const accountFields: OutputSchemaField[] = [
  { key: 'account', label: 'Account Number' },
  { key: 'name', label: 'Name' },
  { key: 'accountType', label: 'Account Type' },
];

function pageSchema({
  itemFieldList,
  labelKey,
}: {
  itemFieldList: OutputSchemaField[];
  labelKey: string;
}): OutputSchema {
  return {
    fields: [
      { key: 'items', label: 'Items', labelKey, listItems: itemFieldList },
      { key: 'totalItems', label: 'Total Items', format: 'number' },
      { key: 'totalPages', label: 'Total Pages', format: 'number' },
      { key: 'currentPage', label: 'Current Page', format: 'number' },
    ],
  };
}

export const bokioSchemas = {
  invoice: { fields: invoiceFields },
  lineItem: { fields: lineItemFields },
  customer: { fields: customerFields },
  item: { fields: itemFields },
  journalEntry: { fields: journalEntryFields },
  invoicePage: pageSchema({ itemFieldList: invoiceFields, labelKey: 'invoiceDate' }),
  customerPage: pageSchema({ itemFieldList: customerFields, labelKey: 'name' }),
  itemPage: pageSchema({ itemFieldList: itemFields, labelKey: 'description' }),
  journalEntryPage: pageSchema({ itemFieldList: journalEntryFields, labelKey: 'title' }),
  accountList: {
    fields: [
      { key: 'items', label: 'Accounts', labelKey: 'name', listItems: accountFields },
      { key: 'totalMatched', label: 'Total Matched', format: 'number' },
      { key: 'returned', label: 'Returned', format: 'number' },
      { key: 'truncated', label: 'Truncated', format: 'boolean' },
    ],
  },
  draftInvoicesByCustomer: {
    fields: [
      { key: 'found', label: 'Customer Found', format: 'boolean' },
      { key: 'message', label: 'Message' },
      { key: 'customerId', label: 'Customer ID' },
      { key: 'customerName', label: 'Customer Name' },
      { key: 'items', label: 'Draft Invoices', labelKey: 'invoiceDate', listItems: invoiceFields },
      { key: 'totalItems', label: 'Total Items', format: 'number' },
      { key: 'totalPages', label: 'Total Pages', format: 'number' },
      { key: 'currentPage', label: 'Current Page', format: 'number' },
    ],
  },
} satisfies Record<string, OutputSchema>;
