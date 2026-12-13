import { intercomAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomClient } from '../common';
import dayjs from 'dayjs';
import { contactOutputSchema } from '../output-schemas';

export const createOrUpdateUserAction = createAction({
	auth: intercomAuth,
	name: 'create-or-update-user',
	classification: 'WRITE',
	displayName: 'Create or Update User',
	description: 'Updates the user with this email, or creates one if none exists.',
	audience: 'both',
	aiMetadata: { description: 'Upsert a user-role contact keyed by email: updates the existing user if one matches that email, otherwise creates a new one. Repeating with the same email and fields converges on the same record, so it is effectively idempotent. Use for users (signed-up contacts); for prospects use Create or Update Lead.', idempotent: true },
	props: {
		info: Property.MarkDown({
			value: 'Empty fields keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		email: Property.ShortText({
			displayName: 'Email',
			description: 'Finds the user. Also their email when a new user is created.',
			required: true,
		}),
		name: Property.ShortText({
			displayName: 'Full Name',
			required: false,
			width: 'half',
		}),
		phone: Property.ShortText({
			displayName: 'Phone',
			required: false,
			width: 'half',
		}),
		userId: Property.ShortText({
			displayName: 'User ID',
			description: 'Your own ID for the user.',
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
			key: 'findUser',
			display: 'section',
			label: 'Find User',
			icon: 'user',
			props: ['info', 'email'],
		},
		{
			key: 'profile',
			display: 'section',
			label: 'Profile',
			icon: 'type',
			props: ['name', 'phone', 'userId', 'createdAt'],
		},
		{
			key: 'customAttributes',
			display: 'section',
			label: 'Custom Attributes',
			icon: 'code',
			props: ['customAttributes'],
		},
	],
	outputSchema: contactOutputSchema,
	async run(context) {
		const client = await intercomClient(context.auth);

		const contact = await client.contacts.search({
			query: {
				operator: 'AND',
				value: [
					{
						field: 'email',
						operator: '=',
						value: context.propsValue.email,
					},
					{
						field: 'role',
						operator: '=',
						value: 'user',
					},
				],
			},
			pagination: { per_page: 1 },
		});

		if (contact.data.length === 0) {
			const response = await client.contacts.create({
				role: 'user',
				email: context.propsValue.email,
				name: context.propsValue.name,
				custom_attributes: context.propsValue.customAttributes,
				signed_up_at: context.propsValue.createdAt
					? dayjs(context.propsValue.createdAt).unix()
					: undefined,
				external_id: context.propsValue.userId,
				phone: context.propsValue.phone,
			});

			return response;
		}

		const contactId = contact.data[0].id;

		const response = await client.contacts.update({
			contact_id: contactId,
			name: context.propsValue.name,
			custom_attributes: context.propsValue.customAttributes,
			signed_up_at: context.propsValue.createdAt
				? dayjs(context.propsValue.createdAt).unix()
				: undefined,
			external_id: context.propsValue.userId,
			phone: context.propsValue.phone,
		});

		return response;
	},
});
