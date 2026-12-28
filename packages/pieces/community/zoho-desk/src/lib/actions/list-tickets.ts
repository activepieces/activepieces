import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { zohoDeskAuth } from '../auth';
import { zohoDeskApi } from '../common/api';
import { zohoDeskProps } from '../common/props';
import { listTicketsOutputSchema } from '../output-schemas';

export const listTicketsAction = createAction({
	auth: zohoDeskAuth,
	name: 'list_tickets',
	outputSchema: listTicketsOutputSchema,
	classification: 'SEARCH',
	description: 'Lists tickets in a Zoho Desk organization.',
	audience: 'human',
	aiMetadata: { description: 'Retrieves tickets from a Zoho Desk organization, optionally expanding related data (contacts, products, departments, team, isRead, assignee) via the include option. Use to browse or page through existing tickets when you do not have a specific ticket ID; requires the organization ID. Read-only and idempotent.', idempotent: true },
	displayName: 'List Tickets',
	propertyGroups: [
		{ key: 'tickets', display: 'section', label: 'Tickets', icon: 'inbox', props: ['orgId', 'include', 'pageNote'] },
	],
	props: {
		orgId: zohoDeskProps.orgId({ required: true }),
		include: Property.StaticMultiSelectDropdown({
			displayName: 'Include',
			required: false,
			description: 'Related records to add to each ticket.',
			options: {
				disabled: false,
				options: [
					{ label: 'Contacts', value: 'contacts' },
					{ label: 'Products', value: 'products' },
					{ label: 'Departments', value: 'departments' },
					{ label: 'Team', value: 'team' },
					{ label: 'Read Status', value: 'isRead' },
					{ label: 'Assignee', value: 'assignee' },
				],
			},
		}),
		pageNote: Property.MarkDown({
			value: 'Returns only the first page of tickets.',
			variant: MarkdownVariant.INFO,
		}),
	},
	async run({ propsValue, auth }) {
		return await zohoDeskApi.listTickets({ auth, orgId: propsValue.orgId, include: propsValue.include });
	},
});
