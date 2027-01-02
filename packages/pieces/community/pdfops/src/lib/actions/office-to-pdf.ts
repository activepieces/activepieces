import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { MAX_FILE_BYTES, request } from '../common/client';
import { writeFileResult } from '../common/output';
import { fileOutputSchema } from '../common/output-schemas';

export const officeToPdf = createAction({
	auth: pdfopsAuth,
	name: 'office_to_pdf',
	displayName: 'Convert Word to PDF',
	description: 'Convert a Word, Excel or PowerPoint file (docx, xlsx, pptx) to PDF.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Converts one docx, xlsx or pptx file of up to 4 MB to a PDF file. Macro-enabled and legacy formats are refused. One conversion counts as 10 calls against PDFops quota.',
		idempotent: false,
	},
	outputSchema: fileOutputSchema,
	props: {
		file: Property.File({ displayName: 'Office File', description: 'A docx, xlsx or pptx file from an earlier step, up to 4 MB. One conversion counts as 10 calls against your quota.', required: true }),
	},
	async run({ auth, propsValue, files }) {
		if (propsValue.file.data.byteLength > MAX_FILE_BYTES) {
			throw new Error(`${propsValue.file.filename} is over the 4 MB limit for conversion.`);
		}
		const form = new FormData();
		form.append('file', new Blob([new Uint8Array(propsValue.file.data)]), propsValue.file.filename);
		const { data } = await request({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/office-to-pdf', body: form });
		return writeFileResult({ files, data, fileName: `${propsValue.file.filename.replace(/\.(docx|xlsx|pptx)$/i, '')}.pdf` });
	},
});
