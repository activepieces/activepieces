import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient } from '../common/client';
import { pdfCoJobs } from '../common/jobs';
import { BARCODE_TYPES, commonProps, PDF_CO_DEFAULTS, pdfCoProps } from '../common/props';
import { pdfCoOutputSchemas } from '../output-schemas';

export const addBarcodeToPdf = createAction({
	name: 'add_barcode_to_pdf',
	classification: 'WRITE',
	displayName: 'Add Barcode to PDF',
	description: 'Generate a barcode image and add it to a specific location on a PDF.',
	audience: 'both',
	aiMetadata: {
		description:
			'Generates a barcode (QR, DataMatrix, Code 128/39, PDF417, EAN-13, or UPC-A) and stamps it onto a source PDF (referenced by URL) at the given x/y coordinates (points from the top-left; page indexes start at 0). Use when an agent needs to embed a scannable code into an existing document. Each call produces a new output PDF file and consumes credits, so it is not idempotent.',
		idempotent: false,
	},
	auth: pdfCoAuth,
	outputSchema: pdfCoOutputSchemas.rawResult,
	propertyGroups: [
		{ key: 'source', display: 'section', label: 'Source', icon: 'file', props: ['sourcePdfUrl', 'pages'] },
		{ key: 'barcode', display: 'section', label: 'Barcode', icon: 'tag', props: ['barcodeValue', 'barcodeType'] },
		{ key: 'position', display: 'section', label: 'Position', icon: 'sliders', props: ['x', 'y', 'width', 'height'] },
	],
	props: {
		sourcePdfUrl: Property.ShortText({
			displayName: 'Source PDF URL',
			description: 'Public link to the PDF.',
			placeholder: 'https://example.com/file.pdf',
			required: true,
		}),
		pages: pdfCoProps.pages({ base: 0 }),
		barcodeValue: Property.ShortText({
			displayName: 'Barcode Value',
			description: 'Text, number or link to encode.',
			required: true,
		}),
		barcodeType: Property.StaticDropdown({
			displayName: 'Barcode Type',
			description: 'Select the type of barcode to generate.',
			required: true,
			defaultValue: 'QRCode',
			options: { disabled: false, options: BARCODE_TYPES },
		}),
		x: Property.Number({
			displayName: 'X Coordinate',
			description: 'Points from the left edge.',
			required: true,
			width: 'half',
		}),
		y: Property.Number({
			displayName: 'Y Coordinate',
			description: 'Points from the top edge.',
			required: true,
			width: 'half',
		}),
		width: Property.Number({
			displayName: 'Width',
			description: 'Points. The image keeps its aspect ratio.',
			required: false,
			width: 'half',
		}),
		height: Property.Number({
			displayName: 'Height',
			description: 'Points. The image keeps its aspect ratio.',
			required: false,
			width: 'half',
		}),
		...commonProps,
		saveOutputFile: pdfCoProps.saveOutputFile({ defaultValue: PDF_CO_DEFAULTS.saveOutputFileOnExistingActions }),
	},
	async run({ auth, propsValue, files }) {
		const apiKey = pdfCoClient.apiKeyOf(auth);
		const generated = pdfCoClient.readRecord(
			await pdfCoClient.request<unknown>({
				apiKey,
				method: HttpMethod.POST,
				path: '/v1/barcode/generate',
				body: { value: propsValue.barcodeValue, type: propsValue.barcodeType, async: false, inline: false },
			}),
		);
		const barcodeImageUrl = generated['url'];
		if (typeof barcodeImageUrl !== 'string' || barcodeImageUrl === '') {
			throw new Error('Failed to get barcode image URL from PDF.co response.');
		}
		const result = pdfCoClient.readRecord(
			await pdfCoClient.request<unknown>({
				apiKey,
				method: HttpMethod.POST,
				path: '/v1/pdf/edit/add',
				body: {
					url: propsValue.sourcePdfUrl,
					images: [
						{
							url: barcodeImageUrl,
							x: propsValue.x,
							y: propsValue.y,
							width: propsValue.width,
							height: propsValue.height,
							pages: propsValue.pages,
						},
					],
					async: false,
					inline: false,
					name: propsValue.fileName,
					expiration: propsValue.expiration,
					httppassword: propsValue.httpPassword,
					httpusername: propsValue.httpUsername,
					password: propsValue.pdfPassword,
				},
			}),
		);
		const saved = await pdfCoJobs.optionalSave({
			files,
			url: result['url'],
			enabled: propsValue.saveOutputFile,
			fileName: propsValue.fileName,
		});
		return { ...result, ...saved };
	},
});
