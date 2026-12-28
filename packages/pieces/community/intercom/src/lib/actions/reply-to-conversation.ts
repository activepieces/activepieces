import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomAuth } from '../auth';
import { commonProps, intercomClient } from '../common';
import { conversationIdProp } from '../common/props';
import { conversationOutputSchema } from '../output-schemas';

export const replyToConversation = createAction({
	auth: intercomAuth,
	name: 'replyToConversation',
	classification: 'WRITE',
	displayName: 'Reply to Conversation',
	description: 'Replies to a conversation as an admin.',
	audience: 'human',
	aiMetadata: { description: 'Post an admin reply (a customer-visible comment) to an existing conversation. Each call adds a new reply, so it is not idempotent. Use to respond within an ongoing conversation; for an admin-only internal note use Add note to conversation, and to start a brand-new message use Send Message.', idempotent: false },
	propertyGroups: [
		{ key: 'conversation', display: 'section', label: 'Conversation', icon: 'inbox', props: ['conversationId'] },
		{ key: 'reply', display: 'section', label: 'Reply', icon: 'reply', props: ['info', 'from', 'body'] },
	],
	props: {
		conversationId: conversationIdProp('Conversation', true),
		info: Property.MarkDown({
			value: 'The contact sees this reply.',
			variant: MarkdownVariant.INFO,
		}),
		from: commonProps.admins({ displayName: 'From', required: true, description: 'The admin the reply is sent as.' }),
		body: Property.LongText({
			displayName: 'Reply',
			required: true,
		}),
	},
	outputSchema: conversationOutputSchema,
	async run(context) {
		const client = await intercomClient(context.auth);

		const response = await client.conversations.reply({
			conversation_id: context.propsValue.conversationId!,
			body: {
				type: 'admin',
				message_type: 'comment',
				body: context.propsValue.body,
				admin_id: context.propsValue.from,
			},
		});

		return response;
	},
});
