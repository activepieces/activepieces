import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { splitOutputSchema } from '../common/output-schemas';
import { readRecord, requestJson } from '../common/client';
import { writeFileResult } from '../common/output';
import { addPdfSource, pdfSourceProps } from '../common/props';

export const splitPdf = createAction({
	auth: pdfopsAuth,
	name: 'split_pdf',
	displayName: 'Split PDF',
	description: 'Split a PDF into several PDF files, by page ranges or by a fixed number of pages. The combined parts must fit in about 3 MB.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Splits a PDF into up to 100 parts, either by page ranges (one part per comma group) or every N pages, and returns each part as a file. Fill exactly one of Ranges or Every. The combined parts must fit in about 3 MB; for one output PDF use Extract Pages. Each call uses PDFops quota and writes a new file.',
		idempotent: false,
	},
	outputSchema: splitOutputSchema,
	props: {
		...pdfSourceProps,
		ranges: Property.ShortText({
			displayName: 'Ranges',
			description: 'One part per comma group, counted from 1, for example 1-2,3-5. Fill this or Every.',
			required: false,
		}),
		every: Property.Number({
			displayName: 'Every N Pages',
			description: 'Make a part for every N pages, for example 2. Fill this or Ranges.',
			required: false,
		}),
	},
	async run({ auth, propsValue, files }) {
		const ranges = propsValue.ranges?.trim() ?? '';
		const hasEvery = propsValue.every !== undefined && propsValue.every !== null;
		if ((ranges !== '') === hasEvery) {
			throw new Error('Fill exactly one of Ranges or Every N Pages.');
		}
		const form = new FormData();
		const stem = addPdfSource({ form, file: propsValue.file, pdfUrl: propsValue.pdfUrl });
		if (ranges !== '') {
			form.append('ranges', ranges);
		} else {
			form.append('every', String(propsValue.every));
		}
		const result = await requestJson({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/split', body: form });
		const parts = Array.isArray(result['parts']) ? result['parts'].map((part) => readRecord(part)) : [];
		const written = [];
		for (const [index, part] of parts.entries()) {
			const encoded = part['pdf'];
			if (typeof encoded !== 'string' || encoded === '') {
				throw new Error(`PDFops returned part ${index + 1} without a PDF.`);
			}
			const saved = await writeFileResult({
				files,
				data: Buffer.from(encoded, 'base64'),
				fileName: `${stem}-part-${index + 1}.pdf`,
			});
			written.push({ pages: part['pages'], page_count: part['page_count'], ...saved });
		}
		return { count: written.length, parts: written };
	},
});
