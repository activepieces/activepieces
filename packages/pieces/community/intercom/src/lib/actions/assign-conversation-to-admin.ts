import { createAction, Property } from '@activepieces/pieces-framework';
import { intercomAuth } from '../auth';
import { commonProps, intercomClient } from '../common';
import { conversationIdProp } from '../common/props';
import { conversationOutputSchema } from '../output-schemas';

export const assignConversationAction = createAction({
	auth: intercomAuth,
	name: 'assignConversationAction',
	classification: 'WRITE',
	displayName: 'Assign Conversation',
	description: 'Assigns a conversation to an admin or a team.',
	audience: 'human',
	aiMetadata: { description: 'Reassign an existing conversation to a specific admin or team by assignee ID, optionally with a message body. The assignee converges on retry, but each call logs a new assignment part and posts the optional message again, so it is not idempotent. The assignee ID must be a valid admin or team ID.', idempotent: false },
	propertyGroups: [
		{ key: 'conversation', display: 'section', label: 'Conversation', icon: 'inbox', props: ['conversationId'] },
		{ key: 'assignment', display: 'section', label: 'Assignment', icon: 'users', props: ['from', 'assigneeId', 'body'] },
	],
	props: {
		conversationId: conversationIdProp('Conversation', true),
		from: commonProps.admins({ displayName: 'From', required: true, description: 'The admin making the assignment.' }),
		assigneeId: Property.ShortText({
			displayName: 'Assignee ID',
			description: 'ID of the admin or team that gets the conversation.',
			placeholder: '4325419',
			required: true,
		}),
		body: Property.LongText({
			displayName: 'Message',
			description: 'Posted in the conversation with the assignment.',
			required: false,
		}),
	},
	outputSchema: conversationOutputSchema,
	async run(context) {
		const client = await intercomClient(context.auth);

		const response = await client.conversations.manage({
			conversation_id: context.propsValue.conversationId!,
			body: {
				type: 'admin',
				message_type: 'assignment',
				admin_id: context.propsValue.from,
				assignee_id: context.propsValue.assigneeId,
				body: context.propsValue.body,
			},
		});

		return response;
	},
});