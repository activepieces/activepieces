import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomAuth } from '../auth';
import { commonProps, intercomClient } from '../common';
import { conversationIdProp } from '../common/props';
import { conversationOutputSchema } from '../output-schemas';

export const addNoteToConversationAction = createAction({
	auth: intercomAuth,
	name: 'addNoteToConversation',
	classification: 'WRITE',
	displayName: 'Add Note to Conversation',
	description: 'Adds an internal note to a conversation.',
	audience: 'human',
	aiMetadata: { description: 'Append an internal admin-only note to an existing conversation; the note is visible to admins but never sent to the contact. Each call adds a new note, so it is not idempotent. To send a customer-visible reply instead, use Reply to conversation.', idempotent: false },
	propertyGroups: [
		{ key: 'conversation', display: 'section', label: 'Conversation', icon: 'inbox', props: ['conversationId'] },
		{ key: 'note', display: 'section', label: 'Note', icon: 'text', props: ['info', 'from', 'body'] },
	],
	props: {
		conversationId: conversationIdProp('Conversation', true),
		info: Property.MarkDown({
			value: 'Only admins see notes. The contact never does.',
			variant: MarkdownVariant.INFO,
		}),
		from: commonProps.admins({ displayName: 'From', required: true, description: 'The admin the note is posted as.' }),
		body: Property.LongText({
			displayName: 'Note',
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
				message_type: 'note',
				body: context.propsValue.body,
				admin_id: context.propsValue.from,
			},
		});

		return response;
	},
});
