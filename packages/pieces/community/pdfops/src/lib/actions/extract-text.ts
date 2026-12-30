import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { textOutputSchema } from '../common/output-schemas';
import { requestJson } from '../common/client';
import { addPdfSource, pdfSourceProps } from '../common/props';

export const extractText = createAction({
	auth: pdfopsAuth,
	name: 'extract_text',
	displayName: 'Extract Text',
	description: 'Extract text from PDF pages, with lines and tables as JSON and optional OCR for scanned pages.',
	audience: 'both',
	classification: 'READ',
	aiMetadata: {
		description:
			'Returns per-page text in reading order, positioned lines and detected tables from a PDF as JSON, up to 200 pages per call. Turn on OCR to read scanned pages (English only, about 12 pages per call; continue with the returned nextPage). Each call uses PDFops quota.',
		idempotent: true,
	},
	outputSchema: textOutputSchema,
	props: {
		...pdfSourceProps,
		pages: Property.ShortText({
			displayName: 'Pages',
			description: 'Pages to read, counted from 1, for example 1-3,5,8-. Leave empty for all pages.',
			required: false,
		}),
		ocr: Property.StaticDropdown({
			displayName: 'OCR',
			description:
				'Read scanned pages that have no text layer. English only. A call with OCR counts as 5 calls against your quota and reads about 12 pages; if more remain, the result has nextPage, so run it again with Pages set to that number followed by a dash (or the rest of your own page list).',
			required: true,
			defaultValue: 'false',
			options: {
				options: [
					{ label: 'Off', value: 'false' },
					{ label: 'Auto (only pages without text)', value: 'auto' },
					{ label: 'All selected pages', value: 'true' },
				],
			},
		}),
	},
	async run({ auth, propsValue }) {
		const form = new FormData();
		addPdfSource({ form, file: propsValue.file, pdfUrl: propsValue.pdfUrl });
		form.append('format', 'json');
		form.append('ocr', propsValue.ocr);
		if (propsValue.pages !== undefined && propsValue.pages.trim() !== '') {
			form.append('pages', propsValue.pages.trim());
		}
		return requestJson({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/extract-text', body: form });
	},
});
