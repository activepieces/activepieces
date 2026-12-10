import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient } from '../common/client';
import { pdfCoJobs } from '../common/jobs';
import { commonProps, PDF_CO_DEFAULTS, pdfCoProps } from '../common/props';
import { pdfCoOutputSchemas } from '../output-schemas';

export const addImageToPdf = createAction({
	name: 'add_image_to_pdf',
	classification: 'WRITE',
	displayName: 'Add Image to PDF',
	description: 'Add an image to a PDF at a set position.',
	audience: 'human',
	aiMetadata: {
		description:
			'Overlays an image (referenced by URL) onto a source PDF (referenced by URL) at the given x/y coordinates, optionally on specific pages (first page is 0). Agents should use Edit PDF (AI), which adds several images, texts and form values in one call. Each call produces a new output PDF file and consumes credits, so it is not idempotent.',
		idempotent: false,
	},
	auth: pdfCoAuth,
	outputSchema: pdfCoOutputSchemas.legacyEdit,
	propertyGroups: [
		{ key: 'source', display: 'section', label: 'Source', icon: 'file', props: ['url', 'pages'] },
		{
			key: 'image',
			display: 'section',
			label: 'Image',
			icon: 'paperclip',
			props: ['imageUrl', 'xCoordinate', 'yCoordinate', 'width', 'height'],
		},
	],
	props: {
		url: Property.ShortText({
			displayName: 'Source PDF URL',
			description: 'Public link to the PDF.',
			placeholder: 'https://example.com/file.pdf',
			required: true,
		}),
		pages: pdfCoProps.pages({ base: 0 }),
		imageUrl: Property.ShortText({
			displayName: 'Image URL',
			description: 'Public link to a PNG or JPG image.',
			placeholder: 'https://example.com/logo.png',
			required: true,
		}),
		xCoordinate: Property.Number({
			displayName: 'X Coordinate',
			description: 'Points from the left edge.',
			required: true,
			width: 'half',
		}),
		yCoordinate: Property.Number({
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
		const body = pdfCoClient.readRecord(
			await pdfCoClient.request<unknown>({
				apiKey: pdfCoClient.apiKeyOf(auth),
				method: HttpMethod.POST,
				path: '/v1/pdf/edit/add',
				body: {
					url: propsValue.url,
					images: [
						{
							url: propsValue.imageUrl,
							x: propsValue.xCoordinate,
							y: propsValue.yCoordinate,
							pages: propsValue.pages,
							height: propsValue.height,
							width: propsValue.width,
						},
					],
					async: false,
					name: propsValue.fileName,
					expiration: propsValue.expiration,
					httppassword: propsValue.httpPassword,
					httpusername: propsValue.httpUsername,
					password: propsValue.pdfPassword,
					inline: false,
				},
			}),
		);
		return pdfCoJobs.legacyEditOutput({ body, files, saveOutputFile: propsValue.saveOutputFile, fileName: propsValue.fileName });
	},
});
