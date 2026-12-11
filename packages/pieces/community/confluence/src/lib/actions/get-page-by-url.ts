import { createAction, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { getPageByUrlOutputSchema } from '../output-schemas';

export const getPageByUrlAction = createAction({
	auth: confluenceAuth,
	name: 'get-page-by-url',
	outputSchema: getPageByUrlOutputSchema,
	classification: 'READ',
	displayName: 'Get Page by URL',
	description: 'Gets a page from its web address.',
	audience: 'both',
	aiMetadata: { description: 'Fetches a single Confluence page when you have its web URL rather than its numeric ID, parsing the page ID out of the URL automatically. Use instead of Get Page Content when the agent only has a copy-pasted page link. The body representation (storage, view, atlas doc, or none) is selectable. Read-only and idempotent.', idempotent: true },
	propertyGroups: [
		{ key: 'source', display: 'section', label: 'Page to Read', icon: 'file', props: ['url', 'bodyFormat'] },
	],
	props: {
		url: Property.ShortText({
			displayName: 'Page URL',
			description: "Paste the page's address from your browser.",
			placeholder: 'https://acme.atlassian.net/wiki/...',
			required: true,
		}),
		bodyFormat: Property.StaticDropdown({
			displayName: 'Body Format',
			description: 'Format of the page body in the output.',
			required: true,
			defaultValue: 'storage',
			display: 'cards',
			options: {
				disabled: false,
				options: [
					{ label: 'Storage', value: 'storage', description: 'XHTML', icon: 'code' },
					{ label: 'View', value: 'view', description: 'HTML', icon: 'text' },
					{ label: 'Atlas Doc', value: 'atlas_doc_format', description: 'ADF as JSON', icon: 'file' },
					{ label: 'None', value: '', description: 'No body', icon: 'blank' },
				],
			},
		}),
	},
	async run(context) {
		const { url, bodyFormat } = context.propsValue;
		const pageId = parsePageIdFromUrl(url);

		if (!pageId) {
			throw new Error(`Could not extract a page ID from the URL: ${url}`);
		}

		return await confluenceApi.getPage({ auth: context.auth, pageId, bodyFormat });
	},
});

function parsePageIdFromUrl(url: string): string | null {
	const pageIdFromPath = url.match(/\/pages\/(\d+)/);
	if (pageIdFromPath) return pageIdFromPath[1];
	const pageIdFromQuery = url.match(/[?&]pageId=(\d+)/);
	if (pageIdFromQuery) return pageIdFromQuery[1];
	return null;
}
