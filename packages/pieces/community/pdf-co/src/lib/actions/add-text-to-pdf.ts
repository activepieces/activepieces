import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient } from '../common/client';
import { pdfCoJobs } from '../common/jobs';
import { commonProps, PDF_CO_DEFAULTS, pdfCoProps } from '../common/props';
import { pdfCoOutputSchemas } from '../output-schemas';

export const addTextToPdf = createAction({
	name: 'add_text_to_pdf',
	classification: 'WRITE',
	displayName: 'Add Text to PDF',
	description: 'Write text onto a PDF at a set position.',
	audience: 'human',
	aiMetadata: {
		description:
			'Stamps a text annotation onto a source PDF (referenced by URL) at the given x/y coordinates, with optional font, size, color, and styling. Page indexes start at 0. Agents should use Edit PDF (AI), which adds several texts, images and form values in one call. Each call produces a new output PDF file and consumes credits, so it is not idempotent.',
		idempotent: false,
	},
	auth: pdfCoAuth,
	outputSchema: pdfCoOutputSchemas.legacyEdit,
	propertyGroups: [
		{ key: 'source', display: 'section', label: 'Source', icon: 'file', props: ['url', 'pages'] },
		{
			key: 'text',
			display: 'section',
			label: 'Text',
			icon: 'type',
			props: ['text', 'fontName', 'fontSize', 'color', 'fontBold', 'fontStrikeout', 'fontUnderline'],
		},
		{
			key: 'position',
			display: 'section',
			label: 'Position',
			icon: 'sliders',
			props: ['xCoordinate', 'yCoordinate', 'textBoxWidth', 'textBoxHeight', 'textBoxAlignment'],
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
		text: Property.LongText({
			displayName: 'Text to Add',
			required: true,
		}),
		fontName: Property.ShortText({
			displayName: 'Font Name',
			description: 'A standard font name, such as Arial or Times New Roman.',
			defaultValue: 'Arial',
			required: false,
		}),
		fontSize: Property.Number({
			displayName: 'Font Size',
			description: 'Points. Default 12.',
			required: false,
			width: 'half',
		}),
		color: Property.ShortText({
			displayName: 'Color',
			description: 'Hex color as RRGGBB or AARRGGBB.',
			defaultValue: '#000000',
			required: false,
			width: 'half',
		}),
		fontBold: Property.Checkbox({
			displayName: 'Bold',
			required: false,
		}),
		fontStrikeout: Property.Checkbox({
			displayName: 'Strikethrough',
			required: false,
		}),
		fontUnderline: Property.Checkbox({
			displayName: 'Underline',
			required: false,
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
		textBoxWidth: Property.Number({
			displayName: 'Text Box Width',
			description: 'In points.',
			required: false,
			width: 'half',
		}),
		textBoxHeight: Property.Number({
			displayName: 'Text Box Height',
			description: 'In points.',
			required: false,
			width: 'half',
		}),
		textBoxAlignment: Property.StaticDropdown({
			displayName: 'Text Box Alignment',
			required: false,
			defaultValue: 'left',
			options: {
				disabled: false,
				options: [
					{ label: 'Left', value: 'left' },
					{ label: 'Right', value: 'right' },
					{ label: 'Center', value: 'center' },
				],
			},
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
					annotations: [
						{
							x: propsValue.xCoordinate,
							y: propsValue.yCoordinate,
							text: propsValue.text,
							type: 'text',
							color: propsValue.color,
							pages: propsValue.pages,
							width: propsValue.textBoxWidth,
							height: propsValue.textBoxHeight,
							alignment: propsValue.textBoxAlignment,
							size: propsValue.fontSize,
							fontName: propsValue.fontName,
							fontBold: propsValue.fontBold,
							fontStrikeout: propsValue.fontStrikeout,
							fontUnderline: propsValue.fontUnderline,
						},
					],
					async: false,
					name: propsValue.fileName,
					expiration: propsValue.expiration,
					httppassword: propsValue.httpPassword,
					httpusername: propsValue.httpUsername,
					password: propsValue.pdfPassword,
				},
			}),
		);
		return pdfCoJobs.legacyEditOutput({ body, files, saveOutputFile: propsValue.saveOutputFile, fileName: propsValue.fileName });
	},
});
