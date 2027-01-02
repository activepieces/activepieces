import type { OutputSchema } from '@activepieces/pieces-framework';

const fileFields = [
	{ key: 'file', label: 'PDF File', format: 'url' as const },
	{ key: 'file_name', label: 'File Name' },
	{ key: 'size_bytes', label: 'Size', format: 'filesize' as const },
];

export const fileOutputSchema: OutputSchema = { fields: fileFields };

export const splitOutputSchema: OutputSchema = {
	fields: [
		{ key: 'count', label: 'Parts', format: 'number' },
		{ key: 'parts', label: 'Files', listItems: [{ key: 'pages', label: 'Pages' }, { key: 'page_count', label: 'Page Count', format: 'number' }, ...fileFields] },
	],
};

export const textOutputSchema: OutputSchema = {
	fields: [
		{ key: 'pageCount', label: 'Page Count', format: 'number' },
		{ key: 'pages', label: 'Pages', listItems: [{ key: 'page', label: 'Page', format: 'number' }, { key: 'text', label: 'Text' }, { key: 'lines', label: 'Lines' }, { key: 'tables', label: 'Tables' }] },
		{ key: 'pagesWithoutText', label: 'Pages Without Text' },
		{ key: 'truncated', label: 'Truncated', format: 'boolean' },
		{ key: 'nextPage', label: 'Next Page', format: 'number' },
		{ key: 'pagesOcr', label: 'Pages Read With OCR' },
		{ key: 'pagesUnreadable', label: 'Unreadable Pages' },
		{ key: 'pagesLowConfidence', label: 'Low Confidence Pages' },
	],
};

export const formFieldsOutputSchema: OutputSchema = {
	fields: [
		{ key: 'count', label: 'Field Count', format: 'number' },
		{ key: 'fields', label: 'Fields', listItems: [{ key: 'name', label: 'Name' }, { key: 'label', label: 'Label' }, { key: 'type', label: 'Type' }, { key: 'value', label: 'Current Value' }, { key: 'options', label: 'Options' }] },
		{ key: 'fillTemplate', label: 'Fill Template' },
		{ key: 'hasXFA', label: 'Has XFA', format: 'boolean' },
		{ key: 'truncated', label: 'Truncated', format: 'boolean' },
	],
};

export const parsedInvoiceOutputSchema: OutputSchema = {
	fields: [
		{ key: 'vendor', label: 'Seller', children: [{ key: 'name', label: 'Name' }, { key: 'address', label: 'Address' }, { key: 'tax_id', label: 'Tax ID' }] },
		{ key: 'customer', label: 'Customer', children: [{ key: 'name', label: 'Name' }] },
		{ key: 'invoice_number', label: 'Invoice Number' },
		{ key: 'invoice_date', label: 'Invoice Date' },
		{ key: 'due_date', label: 'Due Date' },
		{ key: 'currency', label: 'Currency' },
		{ key: 'subtotal', label: 'Subtotal', format: 'number' },
		{ key: 'tax_total', label: 'Tax', format: 'number' },
		{ key: 'grand_total', label: 'Total', format: 'number' },
		{ key: 'amount_due', label: 'Amount Due', format: 'number' },
		{ key: 'line_items', label: 'Line Items' },
		{ key: 'checks', label: 'Checks' },
		{ key: 'date_ambiguous', label: 'Date Ambiguous', format: 'boolean' },
		{ key: 'pages_parsed', label: 'Pages Parsed', format: 'number' },
		{ key: 'model', label: 'Model' },
	],
};
