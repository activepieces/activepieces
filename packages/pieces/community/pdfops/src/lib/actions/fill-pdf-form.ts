import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { fileOutputSchema } from '../common/output-schemas';
import { request } from '../common/client';
import { writeFileResult } from '../common/output';
import { addPdfSource, pdfSourceProps } from '../common/props';

export const fillPdfForm = createAction({
	auth: pdfopsAuth,
	name: 'fill_pdf_form',
	displayName: 'Fill PDF Form',
	description: 'Fill the fillable fields of a PDF form and get the filled PDF back as a file.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Fills AcroForm fields in a PDF from a field-name to value map and returns the filled PDF as a file. Use when the PDF already has fillable fields; field names are matched exactly, then by normalized name or label. Each call uses PDFops quota and writes a new file.',
		idempotent: false,
	},
	outputSchema: fileOutputSchema,
	props: {
		...pdfSourceProps,
		fields: Property.Object({
			displayName: 'Field Values',
			description: 'Field name on the left, value on the right. Checkboxes take true or false. Dropdown and radio values must be one of the field options.',
			required: true,
		}),
		flatten: Property.Checkbox({
			displayName: 'Flatten',
			description: 'Turn the filled values into page content so the result can no longer be edited as a form.',
			required: false,
			defaultValue: false,
		}),
	},
	async run({ auth, propsValue, files }) {
		const form = new FormData();
		const stem = addPdfSource({ form, file: propsValue.file, pdfUrl: propsValue.pdfUrl });
		const values: Record<string, string> = {};
		for (const [name, value] of Object.entries(propsValue.fields)) {
			if (value !== undefined && value !== null) {
				values[name] = typeof value === 'object' ? JSON.stringify(value) : String(value);
			}
		}
		form.append('fields', JSON.stringify(values));
		form.append('flatten', propsValue.flatten === true ? 'true' : 'false');
		const { data } = await request({ apiKey: auth.secret_text, method: HttpMethod.POST, path: '/api/fill-form', body: form });
		return writeFileResult({ files, data, fileName: `${stem}-filled.pdf` });
	},
});
