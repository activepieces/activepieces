import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { fileOutputSchema } from '../common/output-schemas';
import { assertHttpsUrl, assertUploadSize, isFileLike, pdfBlob, readRecord, request } from '../common/client';
import { writeFileResult } from '../common/output';

export const mergePdfs = createAction({
	auth: pdfopsAuth,
	name: 'merge_pdfs',
	displayName: 'Merge PDFs',
	description: 'Combine two or more PDFs into one PDF, in the order given.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Merges 2 to 20 PDFs, given as files and/or public HTTPS links, into one PDF in the order listed (files first, then links). Use to combine documents; form fields are not kept. Each call uses PDFops quota and writes a new file.',
		idempotent: false,
	},
	outputSchema: fileOutputSchema,
	props: {
		files: Property.Array({
			displayName: 'PDF Files',
			description: 'PDFs from earlier steps, merged in this order. Uploads total up to 4 MB per call.',
			required: false,
			properties: {
				file: Property.File({ displayName: 'PDF File', required: true }),
			},
		}),
		urls: Property.Array({
			displayName: 'PDF URLs',
			description: 'Public HTTPS links to PDFs, merged after the files. All inputs together can be up to 25 MB with an API key. A PDF over 4 MB counts as 5 calls.',
			required: false,
		}),
	},
	async run({ auth, propsValue, files }) {
		const uploads = (propsValue.files ?? []).map((item, index) => {
			const file = readRecord(item)['file'];
			if (!isFileLike(file)) {
				throw new Error(`PDF File #${index + 1} could not be read. Pick a file from an earlier step.`);
			}
			return file;
		});
		const urls = (propsValue.urls ?? []).map((url) => String(url)).filter((url) => url.trim() !== '');
		if (uploads.length + urls.length < 2 || uploads.length + urls.length > 20) {
			throw new Error('Give between 2 and 20 PDFs to merge (files, links, or both).');
		}
		assertUploadSize(uploads);
		const form = new FormData();
		uploads.forEach((file) => form.append('pdf', pdfBlob(file), file.filename));
		urls.forEach((url, index) => form.append('pdf_url', assertHttpsUrl(url, `PDF URL #${index + 1}`)));
		const { data } = await request({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/merge', body: form });
		return writeFileResult({ files, data, fileName: 'merged.pdf' });
	},
});
