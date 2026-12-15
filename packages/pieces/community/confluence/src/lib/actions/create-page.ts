import { createAction, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { confluenceProps } from '../common/props';
import { createPageOutputSchema } from '../output-schemas';

export const createPageAction = createAction({
	auth: confluenceAuth,
	name: 'create-page',
	outputSchema: createPageOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Page',
	description: 'Creates a new page in a space with the given title and body.',
	audience: 'human',
	aiMetadata: { description: 'Creates a new Confluence page in the given space with a title and body, optionally nested under a parent page, and either published (current) or saved as a draft. The body is interpreted in the chosen format (storage XHTML, wiki markup, or atlas doc format). Use to author a brand-new page. Not idempotent: each call creates another page even with identical input.', idempotent: false },
	propertyGroups: [
		{ key: 'location', display: 'section', label: 'Location', icon: 'location', props: ['spaceId', 'parentId'] },
		{ key: 'content', display: 'section', label: 'Content', icon: 'text', props: ['title', 'bodyFormat', 'body', 'status'] },
	],
	props: {
		spaceId: confluenceProps.spaceId({ required: true }),
		parentId: confluenceProps.pageId({
			required: false,
			displayName: 'Parent Page',
			description: 'Empty: the page goes under the space home page.',
		}),
		title: Property.ShortText({
			displayName: 'Title',
			required: true,
			placeholder: 'Q3 Release Notes',
		}),
		bodyFormat: Property.StaticDropdown({
			displayName: 'Body Format',
			description: 'Format you write the Body in.',
			required: true,
			defaultValue: 'storage',
			display: 'cards',
			options: {
				disabled: false,
				options: [
					{ label: 'Storage', value: 'storage', description: 'XHTML', icon: 'code' },
					{ label: 'Wiki Markup', value: 'wiki', description: 'Wiki syntax', icon: 'text' },
					{ label: 'Atlas Doc', value: 'atlas_doc_format', description: 'ADF as JSON', icon: 'file' },
				],
			},
		}),
		body: Property.LongText({
			displayName: 'Body',
			description: 'Page content, in the Body Format above.',
			required: false,
		}),
		status: Property.StaticDropdown({
			displayName: 'Status',
			required: true,
			defaultValue: 'current',
			display: 'cards',
			options: {
				disabled: false,
				options: [
					{ label: 'Published', value: 'current', description: 'Live now', icon: 'send' },
					{ label: 'Draft', value: 'draft', description: 'Not published', icon: 'file' },
				],
			},
		}),
	},
	async run(context) {
		const { spaceId, parentId, title, bodyFormat, body, status } = context.propsValue;

		return await confluenceApi.createPage({
			auth: context.auth,
			spaceId,
			parentId: parentId || undefined,
			title,
			status,
			representation: bodyFormat,
			value: body ?? '',
		});
	},
});
