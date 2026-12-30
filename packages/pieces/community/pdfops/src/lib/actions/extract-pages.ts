import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { fileOutputSchema } from '../common/output-schemas';
import { request } from '../common/client';
import { writeFileResult } from '../common/output';
import { addPdfSource, pdfSourceProps } from '../common/props';

export const extractPages = createAction({
	auth: pdfopsAuth,
	name: 'extract_pages',
	displayName: 'Extract Pages',
	description: 'Build a new PDF from chosen pages of a PDF, in the order you list them.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Creates one new PDF from the listed pages of a PDF, in the listed order; repeating a page duplicates it, so it also reorders. Use Split PDF instead to get several parts. Each call uses PDFops quota and writes a new file.',
		idempotent: false,
	},
	outputSchema: fileOutputSchema,
	props: {
		...pdfSourceProps,
		pages: Property.ShortText({
			displayName: 'Pages',
			description: 'Pages to keep, counted from 1, for example 1-3,5,8-. Order is kept, so 3,1 puts page 3 first.',
			required: true,
		}),
	},
	async run({ auth, propsValue, files }) {
		const form = new FormData();
		const stem = addPdfSource({ form, file: propsValue.file, pdfUrl: propsValue.pdfUrl });
		form.append('pages', propsValue.pages.trim());
		const { data } = await request({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/extract-pages', body: form });
		return writeFileResult({ files, data, fileName: `${stem}-pages.pdf` });
	},
});
