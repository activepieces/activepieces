import { createAction, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { commonProps, intercomClient } from '../common';
import { intercomAuth } from '../auth';
import { messageOutputSchema } from '../output-schemas';

export const sendMessageAction = createAction({
	auth: intercomAuth,
	description: 'Sends an email or in-app message from an admin to a contact.',
	audience: 'human',
	aiMetadata: { description: 'Send a new outbound message from an admin to a contact, as either an email (with subject and template) or an in-app chat message. Each call sends a new message and may open a conversation, so it is not idempotent. Use to initiate contact; to respond within an existing conversation use Reply to conversation.', idempotent: false },
	displayName: 'Send Message',
	name: 'send_message',
	classification: 'WRITE',
	propertyGroups: [
		{ key: 'channel', display: 'section', label: 'Channel', icon: 'send', props: ['message_type', 'email_required_fields'] },
		{ key: 'sender', display: 'section', label: 'From and To', icon: 'users', props: ['from', 'to'] },
		{ key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['body'] },
	],
	props: {
		message_type: Property.StaticDropdown({
			displayName: 'Message Type',
			display: 'cards',
			options: {
				options: [
					{ value: 'email', label: 'Email', icon: 'send' },
					{ value: 'inapp', label: 'In App Chat', icon: 'inbox' },
				],
			},
			required: true,
			defaultValue: 'email',
		}),
		email_required_fields: Property.DynamicProperties({
			auth: intercomAuth,
			displayName: 'Email Settings',
			required: true,
			refreshers: ['message_type'],
			props: async ({ message_type }) => {
				let fields: DynamicPropsValue = {};
				if ((message_type as unknown as string) === 'email' || !message_type) {
					fields = {
						subject: Property.ShortText({
							displayName: 'Subject',
							required: true,
						}),
						template: Property.StaticDropdown({
							displayName: 'Template',
							display: 'cards',
							options: {
								options: [
									{ label: 'Personal', value: 'personal' },
									{ label: 'Plain', value: 'plain' },
								],
							},
							required: true,
							defaultValue: 'personal',
						}),
					};
				}
				return fields;
			},
		}),
		from: commonProps.admins({ displayName: 'From', required: true, description: 'The admin the message is sent from.' }),
		to: commonProps.contacts({ displayName: 'To', required: true }),
		body: Property.ShortText({
			displayName: 'Message',
			required: true,
		}),
		create_conversation_without_contact_reply: Property.Checkbox({
			displayName: 'Open Conversation Right Away',
			description: 'Opens an inbox conversation without waiting for a reply.',
			required: false,
			defaultValue: false,
			advanced: true,
		}),
	},
	outputSchema: messageOutputSchema,
	run: async (context) => {
		const client = await intercomClient(context.auth);
		const user = await client.contacts.find({ contact_id: context.propsValue.to });

		const response = await client.messages.create({
			message_type: context.propsValue.message_type as 'email' | 'inapp',
			from: { id: Number(context.propsValue.from), type: 'admin' },
			to: {
				id: context.propsValue.to,
				type: user.role === 'user' ? 'user' : 'lead',
			},
			template: context.propsValue.email_required_fields['template'],
			subject: context.propsValue.email_required_fields['subject'],
			create_conversation_without_contact_reply:
				context.propsValue.create_conversation_without_contact_reply,
			body: context.propsValue.body,
		});

		return response;
	},
});
