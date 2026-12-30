import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfopsAuth } from '../auth';
import { fileOutputSchema } from '../common/output-schemas';
import { request } from '../common/client';
import { writeFileResult } from '../common/output';
import { stemOf } from '../common/props';

export const htmlToPdf = createAction({
	auth: pdfopsAuth,
	name: 'html_to_pdf',
	displayName: 'Convert HTML to PDF',
	description: 'Render an HTML document to a PDF file.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Renders an HTML string (up to 1 MB, JavaScript off, no URL input) to a PDF of up to 50 pages and returns it as a file. Use to turn generated markup such as invoices or reports into a PDF. Counts as 5 calls against PDFops quota and writes a new file.',
		idempotent: false,
	},
	outputSchema: fileOutputSchema,
	props: {
		html: Property.LongText({
			displayName: 'HTML',
			description: 'A full page or a fragment, up to 1 MB. Images and styles load only from public HTTPS hosts; JavaScript does not run.',
			required: true,
		}),
		pageSize: Property.StaticDropdown({
			displayName: 'Page Size',
			required: true,
			defaultValue: 'letter',
			options: {
				options: [
					{ label: 'Letter', value: 'letter' },
					{ label: 'A4', value: 'a4' },
				],
			},
		}),
		landscape: Property.Checkbox({ displayName: 'Landscape', required: false, defaultValue: false }),
		printBackground: Property.Checkbox({
			displayName: 'Print Backgrounds',
			description: 'Include background colors and images.',
			required: false,
			defaultValue: true,
		}),
		fileName: Property.ShortText({
			displayName: 'File Name',
			description: 'Name of the PDF file. Defaults to document.pdf.',
			required: false,
		}),
	},
	async run({ auth, propsValue, files }) {
		const { data } = await request({
			apiKey: auth.secret_text,
			method: HttpMethod.POST,
			path: '/api/html-to-pdf',
			body: {
				html: propsValue.html,
				page_size: propsValue.pageSize,
				landscape: propsValue.landscape === true,
				print_background: propsValue.printBackground !== false,
			},
		});
		return writeFileResult({ files, data, fileName: `${stemOf(propsValue.fileName ?? '')}.pdf` });
	},
});
