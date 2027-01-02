import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { requestJson } from '../common/client';
import { parsedInvoiceOutputSchema } from '../common/output-schemas';
import { addPdfSource, pdfSourceProps } from '../common/props';

export const parseInvoice = createAction({
	auth: pdfopsAuth,
	name: 'parse_invoice',
	displayName: 'Parse Invoice PDF',
	description: 'Get seller, customer, totals and line items from an invoice PDF that has selectable text.',
	audience: 'both',
	classification: 'READ',
	aiMetadata: {
		description:
			'Reads the text layer of an invoice PDF with an AI model and returns seller, customer, number, dates, currency, totals and line items, with checks to verify them. Scanned pages are not supported (use Extract Text with OCR). Uses PDFops quota.',
		idempotent: true,
	},
	outputSchema: parsedInvoiceOutputSchema,
	props: { ...pdfSourceProps },
	async run({ auth, propsValue }) {
		const form = new FormData();
		addPdfSource({ form, file: propsValue.file, pdfUrl: propsValue.pdfUrl });
		return requestJson({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/parse-invoice', body: form });
	},
});
