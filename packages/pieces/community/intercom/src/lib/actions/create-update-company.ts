import { intercomAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { intercomClient } from '../common';
import dayjs from 'dayjs';
import { companyOutputSchema } from '../output-schemas';

export const createOrUpdateCompanyAction = createAction({
	auth: intercomAuth,
	name: 'create-or-update-company',
	classification: 'WRITE',
	displayName: 'Create or Update Company',
	description: 'Creates a company, or updates the one with this Company ID.',
	audience: 'both',
	aiMetadata: {
		description:
			'Create or update a company. With a Company ID, Intercom updates the company that has it or creates one with it, so a retry converges; without a Company ID every call creates a new company. Company ID cannot be changed after creation.',
		idempotent: false,
	},
	props: {
		info: Property.MarkDown({
			value: 'Empty fields keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		companyId: Property.ShortText({
			displayName: 'Company ID',
			description:
				'Your own ID for the company. Enter it, a name, or both. It cannot be changed later.',
			required: false,
		}),
		name: Property.ShortText({
			displayName: 'Name',
			required: false,
		}),
		plan: Property.ShortText({
			displayName: 'Plan',
			required: false,
			width: 'half',
		}),
		industry: Property.ShortText({
			displayName: 'Industry',
			required: false,
			width: 'half',
		}),
		size: Property.Number({
			displayName: 'Size',
			description: 'Number of employees.',
			required: false,
			width: 'half',
		}),
		monthlySpend: Property.Number({
			displayName: 'Monthly Spend',
			description: 'Whole numbers only.',
			required: false,
			width: 'half',
		}),
		website: Property.ShortText({
			displayName: 'Website',
			placeholder: 'https://example.com',
			required: false,
		}),
		remoteCreatedAt: Property.DateTime({
			displayName: 'Created At',
			description: 'When the company was created in your system.',
			required: false,
		}),
		customAttributes: Property.Object({
			displayName: 'Custom Attributes',
			required: false,
		}),
	},
	propertyGroups: [
		{
			key: 'company',
			display: 'section',
			label: 'Company',
			icon: 'users',
			props: ['info', 'companyId', 'name'],
		},
		{
			key: 'profile',
			display: 'section',
			label: 'Profile',
			icon: 'sliders',
			props: ['plan', 'industry', 'size', 'monthlySpend', 'website', 'remoteCreatedAt'],
		},
		{
			key: 'customAttributes',
			display: 'section',
			label: 'Custom Attributes',
			icon: 'code',
			props: ['customAttributes'],
		},
	],
	outputSchema: companyOutputSchema,
	async run(context) {
		const {
			companyId,
			name,
			plan,
			size,
			website,
			industry,
			monthlySpend,
			remoteCreatedAt,
			customAttributes,
		} = context.propsValue;

		if (!companyId && !name) {
			throw new Error('Provide a Company ID or a Name to create or update a company.');
		}

		const client = await intercomClient(context.auth);

		const response = await client.companies.createOrUpdate({
			company_id: companyId,
			name,
			plan,
			size,
			website,
			industry,
			monthly_spend: monthlySpend,
			remote_created_at: remoteCreatedAt ? dayjs(remoteCreatedAt).unix() : undefined,
			custom_attributes: customAttributes,
		});

		return response;
	},
});
