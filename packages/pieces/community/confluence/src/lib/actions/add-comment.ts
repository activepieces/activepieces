import { createAction, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { confluenceProps } from '../common/props';
import { addCommentOutputSchema } from '../output-schemas';

export const addCommentAction = createAction({
	auth: confluenceAuth,
	name: 'add-comment',
	outputSchema: addCommentOutputSchema,
	classification: 'WRITE',
	displayName: 'Add Comment to Page',
	description: 'Adds a footer comment to a page.',
	audience: 'human',
	aiMetadata: { description: 'Posts a new footer comment on a Confluence page, with the comment body given in storage (XHTML) format (plain text is accepted). Use to leave a top-level comment on a page; to respond to an existing comment use Reply to Comment instead. Not idempotent: each call adds another comment.', idempotent: false },
	propertyGroups: [
		{ key: 'page', display: 'section', label: 'Page', icon: 'file', props: ['spaceId', 'pageId'] },
		{ key: 'comment', display: 'section', label: 'Comment', icon: 'reply', props: ['body'] },
	],
	props: {
		spaceId: confluenceProps.spaceId({ required: true }),
		pageId: confluenceProps.pageId({ required: true }),
		body: Property.LongText({
			displayName: 'Comment',
			description: 'Plain text, or Confluence storage format (XHTML).',
			placeholder: 'Looks good to me!',
			required: true,
		}),
	},
	async run(context) {
		const { pageId, body } = context.propsValue;

		return await confluenceApi.createFooterComment({
			auth: context.auth,
			pageId,
			value: body,
		});
	},
});
