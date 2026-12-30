import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { request } from '../common/client';
import { writeFileResult } from '../common/output';
import { fileOutputSchema } from '../common/output-schemas';
import { stemOf } from '../common/props';

export const createInvoice = createAction({
	auth: pdfopsAuth,
	name: 'create_invoice',
	displayName: 'Create Invoice PDF',
	description: 'Create an invoice PDF from a seller, a customer and line items. No template needed.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Builds an invoice PDF from structured data (from, to, items and optional number, dates, currency, tax rate, notes) and returns it as a file. The same input gives the same file. Free plan output carries a small footer line. Uses PDFops quota.',
		idempotent: true,
	},
	outputSchema: fileOutputSchema,
	props: {
		from: Property.LongText({ displayName: 'From', description: 'Seller name and address.', required: true }),
		to: Property.LongText({ displayName: 'To', description: 'Customer name and address.', required: true }),
		items: Property.Json({
			displayName: 'Line Items',
			description: 'A list such as [{"description": "Design work", "quantity": 2, "unit_price": 450}].',
			required: true,
			defaultValue: [{ description: 'Design work', quantity: 2, unit_price: 450 }],
		}),
		invoiceNumber: Property.ShortText({ displayName: 'Invoice Number', required: false }),
		date: Property.ShortText({ displayName: 'Invoice Date', description: 'For example 2027-01-15.', required: false }),
		due: Property.ShortText({ displayName: 'Due Date', required: false }),
		currency: Property.ShortText({ displayName: 'Currency', description: 'Three-letter code, for example USD.', required: false }),
		taxRate: Property.Number({ displayName: 'Tax Rate (%)', required: false }),
		notes: Property.LongText({ displayName: 'Notes', required: false }),
	},
	async run({ auth, propsValue, files }) {
		const optional = {
			invoice_number: propsValue.invoiceNumber,
			date: propsValue.date,
			due: propsValue.due,
			currency: propsValue.currency,
			tax_rate: propsValue.taxRate,
			notes: propsValue.notes,
		};
		const body = {
			from: propsValue.from,
			to: propsValue.to,
			items: propsValue.items,
			...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined && value !== null && value !== '')),
		};
		const { data } = await request({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/invoice', body });
		return writeFileResult({ files, data, fileName: `${stemOf(propsValue.invoiceNumber || 'invoice')}.pdf` });
	},
});
