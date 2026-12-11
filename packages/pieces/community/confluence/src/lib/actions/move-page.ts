import { createAction, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { confluenceProps } from '../common/props';
import { movePageOutputSchema } from '../output-schemas';

export const movePageAction = createAction({
	auth: confluenceAuth,
	name: 'move-page',
	outputSchema: movePageOutputSchema,
	classification: 'WRITE',
	displayName: 'Move Page',
	description: 'Moves a page inside, before or after another page.',
	audience: 'human',
	aiMetadata: { description: 'Repositions a Confluence page in the content tree relative to a target page: append it as the last child of the target, or place it as a sibling before or after the target. Use to re-parent or reorder a page. Requires the page ID and the target page ID. Effectively idempotent — re-running with the same position and target leaves the page in the same place.', idempotent: true },
	propertyGroups: [
		{ key: 'page', display: 'section', label: 'Page', icon: 'file', props: ['spaceId', 'pageId'] },
		{ key: 'destination', display: 'section', label: 'Destination', icon: 'location', props: ['targetPageId', 'position'] },
	],
	props: {
		spaceId: confluenceProps.spaceId({ required: true }),
		pageId: confluenceProps.pageId({ required: true }),
		position: Property.StaticDropdown({
			displayName: 'Position',
			description: 'Where the page goes, relative to the target page.',
			required: true,
			defaultValue: 'append',
			display: 'cards',
			options: {
				disabled: false,
				options: [
					{ label: 'Inside', value: 'append', description: 'Last child', icon: 'inbox' },
					{ label: 'Before', value: 'before', description: 'Same level', icon: 'reply' },
					{ label: 'After', value: 'after', description: 'Same level', icon: 'send' },
				],
			},
		}),
		targetPageId: Property.ShortText({
			displayName: 'Target Page ID',
			description: "The number after /pages/ in the target page's URL.",
			placeholder: '123456789',
			required: true,
		}),
	},
	async run(context) {
		const { pageId, position, targetPageId } = context.propsValue;

		await confluenceApi.movePage({ auth: context.auth, pageId, position, targetPageId });

		return { success: true, pageId, position, targetPageId };
	},
});
