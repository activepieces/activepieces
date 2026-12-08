import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { pdfCoAuth } from '../auth';
import { pdfCoClient } from '../common/client';
import { commonProps, pdfCoProps } from '../common/props';
import { pdfCoOutputSchemas } from '../output-schemas';

export const extractTablesFromPdf = createAction({
	name: 'extract_tables_from_pdf',
	classification: 'READ',
	displayName: 'Extract Tables from PDF (using Template)',
	description: 'Pull the tables a Document Parser template finds in a PDF.',
	audience: 'human',
	aiMetadata: {
		description:
			'Extracts table data from a source PDF (referenced by URL) using a predefined PDF.co Document Parser template; requires a Template ID created beforehand in the PDF.co dashboard. Agents should use Parse Document (AI), which also returns the template fields. Read-only and idempotent (consumes credits).',
		idempotent: true,
	},
	auth: pdfCoAuth,
	outputSchema: pdfCoOutputSchemas.extractTables,
	propertyGroups: [
		{ key: 'source', display: 'section', label: 'Source', icon: 'file', props: ['url', 'pages'] },
		{ key: 'template', display: 'section', label: 'Template', icon: 'code', props: ['templateId'] },
	],
	props: {
		url: Property.ShortText({
			displayName: 'Source PDF URL',
			description: 'Public link to the PDF.',
			placeholder: 'https://example.com/file.pdf',
			required: true,
		}),
		pages: pdfCoProps.pages({
			base: 0,
			description: "Comma-separated; first page is 0. Overrides the template's pages.",
		}),
		templateId: Property.ShortText({
			displayName: 'Template ID',
			description: 'ID of a Document Parser template that finds the tables.',
			placeholder: '12345',
			required: true,
		}),
		profiles: Property.Json({
			displayName: 'Profiles',
			description: 'Extra PDF.co options as JSON.',
			required: false,
			advanced: true,
		}),
		...commonProps,
	},
	async run({ auth, propsValue }) {
		const { url, templateId, pages, pdfPassword, fileName, httpPassword, httpUsername, expiration, profiles } = propsValue;
		const text = (value: unknown): value is string => typeof value === 'string' && value !== '';
		const serialized = pdfCoClient.serializeProfiles(profiles);
		const response = pdfCoClient.readRecord(
			await pdfCoClient.request<unknown>({
				apiKey: pdfCoClient.apiKeyOf(auth),
				method: HttpMethod.POST,
				path: '/v1/pdf/documentparser',
				body: {
					url,
					templateId,
					httppassword: httpPassword,
					httpusername: httpUsername,
					async: false,
					inline: true,
					outputFormat: 'JSON',
					...(text(pages) ? { pages } : {}),
					...(text(pdfPassword) ? { password: pdfPassword } : {}),
					...(text(fileName) ? { name: fileName } : {}),
					...(expiration === undefined ? {} : { expiration }),
					...(serialized === undefined ? {} : { profiles: serialized }),
				},
			}),
		);
		const parsed = pdfCoClient.readRecord(response['body']);
		const objects = Array.isArray(parsed['objects']) ? parsed['objects'] : [];
		return {
			extractedTables: objects.filter((item) => pdfCoClient.readRecord(item)['objectType'] === 'table'),
			templateNameUsed: parsed['templateName'],
		};
	},
});
