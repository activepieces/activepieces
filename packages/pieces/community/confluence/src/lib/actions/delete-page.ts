import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { confluenceProps } from '../common/props';
import { deletePageOutputSchema } from '../output-schemas';

export const deletePageAction = createAction({
	auth: confluenceAuth,
	name: 'delete-page',
	outputSchema: deletePageOutputSchema,
	classification: 'DESTRUCTIVE',
	displayName: 'Delete Page',
	description: 'Trashes or permanently deletes a page.',
	audience: 'human',
	aiMetadata: { description: 'Deletes a Confluence page by ID; by default it is moved to the trash, or when "purge permanently" is enabled it is removed from the trash for good. Use to remove a page. Not idempotent in practice: it mutates page state and re-running after deletion errors rather than returning the same result, and a purge is irreversible.', idempotent: false },
	propertyGroups: [
		{ key: 'page', display: 'section', label: 'Page', icon: 'file', props: ['spaceId', 'pageId'] },
		{ key: 'deletion', display: 'section', label: 'Deletion', icon: 'trash', props: ['purgeWarning', 'purge'] },
	],
	props: {
		spaceId: confluenceProps.spaceId({ required: true }),
		pageId: confluenceProps.pageId({ required: true }),
		purgeWarning: Property.MarkDown({
			value: 'Purging deletes a page from the trash for good. It cannot be undone.',
			variant: MarkdownVariant.WARNING,
		}),
		purge: Property.Checkbox({
			displayName: 'Purge Permanently',
			description: 'Only works on a page already in the trash. Off: move it to the trash.',
			required: false,
			defaultValue: false,
		}),
	},
	async run(context) {
		const { pageId, purge } = context.propsValue;

		await confluenceApi.deletePage({ auth: context.auth, pageId, purge });

		return { success: true, pageId };
	},
});
