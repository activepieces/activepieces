import { createAction, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { replyToCommentOutputSchema } from '../output-schemas';

export const replyToCommentAction = createAction({
	auth: confluenceAuth,
	name: 'reply-to-comment',
	outputSchema: replyToCommentOutputSchema,
	classification: 'WRITE',
	displayName: 'Reply to Comment',
	description: 'Replies to an existing footer comment on a page.',
	audience: 'both',
	aiMetadata: { description: 'Posts a reply nested under an existing footer comment, identified by the parent comment ID, with the reply body in storage (XHTML) format. Use to respond in a comment thread; to start a new top-level comment use Add Comment to Page instead. Not idempotent: each call adds another reply.', idempotent: false },
	propertyGroups: [
		{ key: 'reply', display: 'section', label: 'Reply', icon: 'reply', props: ['parentCommentId', 'body'] },
	],
	props: {
		parentCommentId: Property.ShortText({
			displayName: 'Comment ID',
			description: 'ID of the footer comment to reply to. List Comments returns it.',
			placeholder: '123456789',
			required: true,
		}),
		body: Property.LongText({
			displayName: 'Reply',
			description: 'Plain text, or Confluence storage format (XHTML).',
			required: true,
		}),
	},
	async run(context) {
		const { parentCommentId, body } = context.propsValue;

		return await confluenceApi.createFooterComment({
			auth: context.auth,
			parentCommentId,
			value: body,
		});
	},
});
