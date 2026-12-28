import { intercomAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomClient } from '../common';
import dayjs from 'dayjs';
import { contactOutputSchema } from '../output-schemas';

export const createOrUpdateLeadAction = createAction({
	auth: intercomAuth,
	name: 'create-or-update-lead',
	classification: 'WRITE',
	displayName: 'Create or Update Lead',
	description: 'Creates a lead, or updates one when a Lead ID is given.',
	audience: 'both',
	aiMetadata: { description: 'Update a lead (prospect contact) when a Lead ID is given (errors if none is found), otherwise create a new lead. With a Lead ID a retry writes the same values; without one each call creates another lead, so it is not marked idempotent. For signed-up users use Create/Update User instead.', idempotent: false },
	props: {
		info: Property.MarkDown({
			value: 'Empty fields keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		leadId: Property.ShortText({
			displayName: 'Lead ID',
			description: 'Fill in to update this lead. Leave empty to create one.',
			required: false,
		}),
		name: Property.ShortText({
			displayName: 'Full Name',
			required: false,
		}),
		email: Property.ShortText({
			displayName: 'Email',
			required: false,
			width: 'half',
		}),
		phone: Property.ShortText({
			displayName: 'Phone',
			required: false,
			width: 'half',
		}),
		unsubscribe: Property.Checkbox({
			displayName: 'Unsubscribe from Emails',
			description: 'Turn on to unsubscribe the lead. Off leaves the current setting.',
			required: false,
		}),
		createdAt: Property.DateTime({
			displayName: 'Signed Up At',
			required: false,
		}),
		customAttributes: Property.Object({
			displayName: 'Custom Attributes',
			required: false,
		}),
	},
	propertyGroups: [
		{
			key: 'lead',
			display: 'section',
			label: 'Lead',
			icon: 'user',
			props: ['info', 'leadId', 'name'],
		},
		{
			key: 'contactDetails',
			display: 'section',
			label: 'Contact Details',
			icon: 'send',
			props: ['email', 'phone', 'unsubscribe'],
		},
		{
			key: 'more',
			display: 'section',
			label: 'More',
			icon: 'sliders',
			props: ['createdAt', 'customAttributes'],
		},
	],
	outputSchema: contactOutputSchema,
	async run(context) {
		const { leadId, name, email, phone, unsubscribe, createdAt, customAttributes } =
			context.propsValue;
		const client = await intercomClient(context.auth);

		if (leadId) {
			const lead = await client.contacts.search({
				query: {
					operator: 'AND',
					value: [
						{
							field: 'id',
							operator: '=',
							value: leadId,
						},
						{
							field: 'role',
							operator: '=',
							value: 'lead',
						},
					],
				},
				pagination: { per_page: 1 },
			});

			if (lead.data.length === 0) {
				throw new Error('Could not find lead with this id.');
			}

			const response = await client.contacts.update({
				contact_id: lead.data[0].id,
				name: name,
				email: email,
				phone: phone,
				unsubscribed_from_emails: unsubscribe === true ? true : undefined,
				custom_attributes: customAttributes,
				signed_up_at: createdAt ? dayjs(createdAt).unix() : undefined,
			});

			return response;
		}

		const response = await client.contacts.create({
			role: 'lead',
			name: name,
			email: email,
			phone: phone,
			unsubscribed_from_emails: unsubscribe === true ? true : undefined,
			custom_attributes: customAttributes,
			signed_up_at: createdAt ? dayjs(createdAt).unix() : undefined,
		});

		return response;
	},
});
