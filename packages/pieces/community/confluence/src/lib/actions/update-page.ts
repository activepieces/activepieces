import { createAction, isNil, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { confluenceProps } from '../common/props';
import { updatePageOutputSchema } from '../output-schemas';

export const updatePageAction = createAction({
	auth: confluenceAuth,
	name: 'update-page',
	outputSchema: updatePageOutputSchema,
	classification: 'WRITE',
	displayName: 'Update Page',
	description: 'Updates the title, body, or status of an existing page.',
	audience: 'human',
	aiMetadata: { description: 'Updates an existing Confluence page identified by page ID, changing its title, body, and/or status; blank title or body fields keep the current values. Reads the current version first and bumps the version number on save. Use to edit a known page. Not strictly idempotent: each call increments the page version even when content is unchanged.', idempotent: false },
	propertyGroups: [
		{ key: 'page', display: 'section', label: 'Page', icon: 'file', props: ['spaceId', 'pageId'] },
		{ key: 'changes', display: 'section', label: 'Changes', icon: 'type', props: ['keepNote', 'title', 'bodyFormat', 'body', 'status'] },
	],
	props: {
		spaceId: confluenceProps.spaceId({ required: true }),
		pageId: confluenceProps.pageId({ required: true }),
		keepNote: Property.MarkDown({
			value: 'Empty fields keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		title: Property.ShortText({
			displayName: 'Title',
			required: false,
		}),
		bodyFormat: Property.StaticDropdown({
			displayName: 'Body Format',
			description: 'Format of the new Body. Ignored when Body is empty.',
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
			description: 'New page content, in the Body Format above.',
			required: false,
		}),
		status: Property.StaticDropdown({
			displayName: 'Status',
			required: false,
			options: {
				disabled: false,
				options: [
					{ label: 'Published', value: 'current' },
					{ label: 'Draft', value: 'draft' },
				],
			},
		}),
	},
	async run(context) {
		const { pageId, title, bodyFormat, body, status } = context.propsValue;

		const current = await confluenceApi.getPage({
			auth: context.auth,
			pageId,
			bodyFormat: 'storage',
		});

		const keepBody = isNil(body) || body === '';

		return await confluenceApi.updatePage({
			auth: context.auth,
			pageId,
			status: status || current.status,
			title: title || current.title,
			representation: keepBody ? 'storage' : bodyFormat,
			value: keepBody ? current.body?.storage?.value ?? '' : body,
			versionNumber: current.version.number + 1,
		});
	},
});
