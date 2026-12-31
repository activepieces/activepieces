import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const createPreHireAction = createAction({
	auth: workdayAuth,
	name: 'create_pre_hire',
	classification: 'WRITE',
	displayName: 'Create Pre-Hire',
	description: 'Creates a new pre-hire record in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Creates a pre-hire/applicant record in Workday with legal name, contact details (email plus optional phone), and an ISO 3166-1 Alpha-3 country code. Use to register a candidate before running the Hire Employee action against them. Country is required by Workday. Not idempotent: each call submits a new applicant, with no key to update an existing one.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'name',
			display: 'section',
			label: 'Name',
			icon: 'user',
			props: ['connectionNotice', 'firstName', 'lastName'],
		},
		{
			key: 'contact_details',
			display: 'section',
			label: 'Contact details',
			icon: 'send',
			props: ['email', 'phone', 'country'],
		},
	],
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu' }),
		firstName: Property.ShortText({
			displayName: 'First Name',
			description: 'Legal first name.',
			placeholder: 'Jane',
			required: true,
			width: 'half',
		}),
		lastName: Property.ShortText({
			displayName: 'Last Name',
			description: 'Legal last name.',
			placeholder: 'Doe',
			required: true,
			width: 'half',
		}),
		email: Property.ShortText({
			displayName: 'Email',
			placeholder: 'jane@example.com',
			required: true,
		}),
		phone: Property.ShortText({
			displayName: 'Phone',
			description: 'Saved as a work mobile number.',
			placeholder: '4155550100',
			required: false,
		}),
		country: Property.ShortText({
			displayName: 'Country',
			description: 'Three-letter code, e.g. GBR. Used for the name and the phone.',
			required: true,
			defaultValue: 'USA',
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.createPreHire({
			auth,
			firstName: propsValue.firstName,
			lastName: propsValue.lastName,
			email: propsValue.email,
			phone: propsValue.phone,
			country: propsValue.country,
		});
	},
});
