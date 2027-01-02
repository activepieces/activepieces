import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { requestJson } from '../common/client';
import { formFieldsOutputSchema } from '../common/output-schemas';
import { addPdfSource, pdfSourceProps } from '../common/props';

export const getFormFields = createAction({
	auth: pdfopsAuth,
	name: 'get_form_fields',
	displayName: 'Get PDF Form Fields',
	description: 'List the fillable fields of a PDF form with their exact names, ready to map into Fill PDF Form.',
	audience: 'both',
	classification: 'READ',
	aiMetadata: {
		description:
			'Lists the AcroForm fields of a PDF (name, label, type, options) and a fill template. Call it before Fill PDF Form when field names are unknown. A PDF without form fields returns count 0. Uses PDFops quota.',
		idempotent: true,
	},
	outputSchema: formFieldsOutputSchema,
	props: { ...pdfSourceProps },
	async run({ auth, propsValue }) {
		const form = new FormData();
		addPdfSource({ form, file: propsValue.file, pdfUrl: propsValue.pdfUrl });
		return requestJson({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/inspect', body: form });
	},
});
