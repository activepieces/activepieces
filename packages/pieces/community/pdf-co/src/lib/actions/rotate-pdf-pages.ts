import { createAction, Property } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient } from '../common/client';
import { pdfCoFiles } from '../common/files';
import { pdfCoJobs } from '../common/jobs';
import { pdfCoProps } from '../common/props';
import { pdfCoOutputSchemas } from '../output-schemas';

export const rotatePdfPages = createAction({
	auth: pdfCoAuth,
	name: 'rotate_pdf_pages',
	displayName: 'Rotate PDF Pages',
	description: 'Rotate all or some pages of a PDF by 90, 180 or 270 degrees.',
	audience: 'both',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Rotates the selected pages of a PDF (public URL or file) clockwise by 90, 180 or 270 degrees into a new PDF; leave pages empty to rotate every page. Page numbers start at 0 here. Costs 7 credits per page. Not idempotent: each call runs a new job and creates a new output.',
		idempotent: false,
	},
	outputSchema: pdfCoOutputSchemas.fileResult,
	propertyGroups: [
		{ key: 'source', display: 'section', label: 'Source', icon: 'file', props: ['sourceUrl', 'sourceFile', 'sourceInfo', 'pages'] },
		{ key: 'rotation', display: 'section', label: 'Rotation', icon: 'sliders', props: ['angle'] },
	],
	props: {
		sourceUrl: pdfCoProps.sourceUrl(),
		sourceFile: pdfCoProps.sourceFile(),
		sourceInfo: pdfCoProps.sourceInfo(),
		pages: pdfCoProps.pages({ base: 0 }),
		angle: Property.StaticDropdown({
			displayName: 'Angle',
			description: 'How far to turn the pages, clockwise.',
			display: 'cards',
			required: true,
			defaultValue: '90',
			options: {
				disabled: false,
				options: [
					{ label: '90°', description: 'Quarter turn', value: '90' },
					{ label: '180°', description: 'Upside down', value: '180' },
					{ label: '270°', description: 'Three quarters', value: '270' },
				],
			},
		}),
		...pdfCoProps.httpAuth(),
		...pdfCoProps.output(),
	},
	async run({ auth, propsValue, files }) {
		const apiKey = pdfCoClient.apiKeyOf(auth);
		const angle = Number(propsValue.angle);
		if (![90, 180, 270].includes(angle)) {
			throw new Error('Angle must be 90, 180 or 270.');
		}
		const url = await pdfCoFiles.resolveSource({ apiKey, url: propsValue.sourceUrl, file: propsValue.sourceFile });
		const pages = pdfCoFiles.nonEmptyString(propsValue.pages);
		return pdfCoJobs.runFileAction({
			apiKey,
			files,
			path: '/v1/pdf/edit/rotate',
			body: { url, angle, ...(pages === undefined ? {} : { pages: pages.trim() }) },
			common: propsValue,
		});
	},
});
