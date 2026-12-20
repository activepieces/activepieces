import { createAction, Property } from '@activepieces/pieces-framework';
import { zohoDeskAuth } from '../auth';
import { zohoDeskApi } from '../common/api';
import { zohoDeskProps } from '../common/props';
import { createTicketOutputSchema } from '../output-schemas';

export const createTicketAction = createAction({
	auth: zohoDeskAuth,
	name: 'create_ticket',
	outputSchema: createTicketOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Ticket',
	description: 'Creates a new ticket.',
	audience: 'human',
	aiMetadata: { description: 'Creates a new support ticket in a Zoho Desk organization. Use when an agent needs to log a new issue or request; requires the organization ID, a department ID, a subject, and a description, with optional contact, status, priority, channel, assignee, and custom fields. Not idempotent — each call creates a separate ticket.', idempotent: false },
	propertyGroups: [
		{ key: 'destination', display: 'section', label: 'Create in', icon: 'inbox', props: ['orgId', 'departmentId'] },
		{ key: 'ticket', display: 'section', label: 'Ticket', icon: 'text', props: ['subject', 'description'] },
		{ key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['contactId', 'email', 'phone'] },
		{ key: 'details', display: 'section', label: 'Details', icon: 'sliders', props: ['status', 'priority', 'channel', 'language', 'dueDate'] },
		{ key: 'assignment', display: 'section', label: 'Assignment', icon: 'users', props: ['assigneeId', 'entitySkills'] },
	],
	props: {
		orgId: zohoDeskProps.orgId({ required: true }),
		departmentId: zohoDeskProps.departmentId({ required: true }),
		subject: Property.ShortText({
			displayName: 'Subject',
			required: true,
			placeholder: 'Order arrived damaged',
		}),
		description: Property.LongText({
			displayName: 'Description',
			required: true,
			placeholder: 'The package arrived with a cracked screen.',
		}),
		contactId: Property.ShortText({
			displayName: 'Contact ID',
			required: false,
			description: 'Zoho Desk needs a contact for every ticket. Use Find Contact to get the ID by email.',
		}),
		email: Property.ShortText({
			displayName: 'Email',
			required: false,
			placeholder: 'jane@example.com',
			width: 'half',
		}),
		phone: Property.ShortText({
			displayName: 'Phone',
			required: false,
			placeholder: '+1 555 0100',
			width: 'half',
		}),
		status: Property.StaticDropdown({
			displayName: 'Status',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Open', value: 'Open' },
					{ label: 'On Hold', value: 'On Hold' },
					{ label: 'Escalated', value: 'Escalated' },
					{ label: 'Closed', value: 'Closed' },
				],
			},
			defaultValue: 'Open',
		}),
		priority: Property.StaticDropdown({
			displayName: 'Priority',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Low', value: 'Low' },
					{ label: 'Medium', value: 'Medium' },
					{ label: 'High', value: 'High' },
					{ label: 'Urgent', value: 'Urgent' },
				],
			},
			defaultValue: 'Medium',
		}),
		channel: Property.StaticDropdown({
			displayName: 'Channel',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Email', value: 'Email' },
					{ label: 'Phone', value: 'Phone' },
					{ label: 'Chat', value: 'Chat' },
					{ label: 'Web', value: 'Web' },
					{ label: 'Social', value: 'Social' },
				],
			},
			defaultValue: 'Web',
		}),
		language: Property.ShortText({
			displayName: 'Language',
			required: false,
			width: 'half',
			defaultValue: 'English',
		}),
		dueDate: Property.DateTime({
			displayName: 'Due Date',
			required: false,
		}),
		assigneeId: Property.ShortText({
			displayName: 'Assignee ID',
			required: false,
		}),
		entitySkills: Property.Array({
			displayName: 'Skills',
			required: false,
			description: 'IDs of the skills the ticket needs.',
		}),
		category: Property.ShortText({
			displayName: 'Category',
			required: false,
			advanced: true,
		}),
		subCategory: Property.ShortText({
			displayName: 'Subcategory',
			required: false,
			advanced: true,
		}),
		classification: Property.ShortText({
			displayName: 'Classification',
			required: false,
			placeholder: 'Problem',
			advanced: true,
		}),
		productId: Property.ShortText({
			displayName: 'Product ID',
			required: false,
			advanced: true,
		}),
		customFields: Property.Object({
			displayName: 'Custom Fields',
			required: false,
			description: "Keys are the fields' API names, such as cf_order_id.",
			advanced: true,
		}),
	},
	async run({ propsValue, auth }) {
		const {
			orgId,
			departmentId,
			contactId,
			subject,
			description,
			email,
			phone,
			status,
			priority,
			category,
			subCategory,
			dueDate,
			channel,
			assigneeId,
			productId,
			classification,
			language,
			entitySkills,
			customFields,
		} = propsValue;

		return await zohoDeskApi.createTicket({
			auth,
			orgId,
			departmentId,
			subject,
			description,
			contactId,
			email,
			phone,
			status,
			priority,
			category,
			subCategory,
			dueDate,
			channel,
			assigneeId,
			productId,
			classification,
			language,
			entitySkills,
			customFields,
		});
	},
});
