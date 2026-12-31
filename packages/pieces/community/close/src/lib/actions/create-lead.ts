import { closeOutputSchemas } from '../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { closeAuth } from '../auth';
import { HttpMethod } from '@activepieces/pieces-common';
import { closeApiCall } from '../common/client';
import { customFields, statusId } from '../common/props';

export const createLead = createAction({
	auth: closeAuth,
	name: 'create_lead',
	classification: 'WRITE',
	displayName: 'Create Lead',
	description: 'Creates a lead in Close, with its contacts if you add them.',
	audience: 'human',
	aiMetadata: {
		description: 'Creates a new lead (company/account) in Close CRM, optionally with an inline list of contacts, custom fields, and an initial status. Use to add a prospect or account to the CRM. Each call creates a separate lead, so it is not idempotent; repeated calls produce duplicates. Lead name is required.',
		idempotent: false,
	},
	outputSchema: closeOutputSchemas.raw.lead,
	props: {
		name: Property.ShortText({
			displayName: 'Lead Name',
			description: 'The company or person this lead is for.',
			required: true,
			placeholder: 'Acme Inc.',
			width: 'half',
		}),
		url: Property.ShortText({
			displayName: 'Website',
			required: false,
			placeholder: 'https://acme.com',
		}),
		description: Property.LongText({
			displayName: 'Description',
			required: false,
			placeholder: 'What this company does, how you found them…',
		}),
		contacts: Property.Array({
			displayName: 'Contacts',
			description: 'Each contact is created on this lead.',
			required: false,
			properties: {
				name: Property.ShortText({
					displayName: 'Name',
					required: true,
					placeholder: 'Jane Doe',
				}),
				title: Property.ShortText({
					displayName: 'Job Title',
					required: false,
					placeholder: 'Head of Sales',
				}),
				officePhone: Property.ShortText({
					displayName: 'Office Phone',
					required: false,
					placeholder: '+1 555 010 0100',
				}),
				mobilePhone: Property.ShortText({
					displayName: 'Mobile Phone',
					required: false,
					placeholder: '+1 555 010 0100',
				}),
				homePhone: Property.ShortText({
					displayName: 'Home Phone',
					required: false,
					placeholder: '+1 555 010 0100',
				}),
				directPhone: Property.ShortText({
					displayName: 'Direct Phone',
					required: false,
					placeholder: '+1 555 010 0100',
				}),
				faxPhone: Property.ShortText({
					displayName: 'Fax Phone',
					required: false,
					placeholder: '+1 555 010 0100',
				}),
				otherPhone: Property.ShortText({
					displayName: 'Other Phone',
					required: false,
					placeholder: '+1 555 010 0100',
				}),
				officeEmail: Property.ShortText({
					displayName: 'Office Email',
					required: false,
					placeholder: 'jane@acme.com',
				}),
				homeEmail: Property.ShortText({
					displayName: 'Home Email',
					required: false,
					placeholder: 'jane@acme.com',
				}),
				directEmail: Property.ShortText({
					displayName: 'Direct Email',
					required: false,
					placeholder: 'jane@acme.com',
				}),
				otherEmail: Property.ShortText({
					displayName: 'Other Email',
					required: false,
					placeholder: 'jane@acme.com',
				}),
				url: Property.ShortText({
					displayName: 'Website',
					required: false,
					placeholder: 'https://acme.com',
				}),
			},
		}),
		statusId: statusId({ objectType: 'lead', description: 'Empty: your first lead status.', width: 'half' }),
		customFields: customFields('lead'),
	},
	propertyGroups: [
		{
			key: 'lead',
			display: 'section',
			label: 'Lead',
			icon: 'tag',
			props: ['name', 'statusId', 'url', 'description'],
		},
		{
			key: 'people',
			display: 'section',
			label: 'People',
			icon: 'users',
			props: ['contacts'],
		},
		{
			key: 'more',
			display: 'section',
			label: 'More details',
			icon: 'sliders',
			props: ['customFields'],
		},
	],
	async run(context) {
		const { name, url, description, statusId } = context.propsValue;
		const contacts = (context.propsValue.contacts as ContactInfo[]) ?? [];
		const customFields = context.propsValue.customFields ?? {};

		const transformedCustomFields = Object.fromEntries(
			Object.entries(customFields)
				.filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && v.length === 0))
				.map(([key, value]) => [`custom.${key}`, value]),
		);

		const transformedContacts = contacts.map((contact) => {
			const phoneTypes = [
				'officePhone',
				'mobilePhone',
				'homePhone',
				'directPhone',
				'faxPhone',
				'otherPhone',
			] as const;

			const emailTypes = ['officeEmail', 'homeEmail', 'directEmail', 'otherEmail'] as const;

			const phones = phoneTypes
				.filter((key) => contact[key]?.trim())
				.map((key) => ({
					type: key.replace('Phone', ''),
					phone: contact[key]!.trim(),
				}));

			const emails = emailTypes
				.filter((key) => contact[key]?.trim())
				.map((key) => ({
					type: key.replace('Email', ''),
					email: contact[key]!.trim(),
				}));

			return {
				name: contact.name?.trim(),
				title: contact.title?.trim(),
				phones: phones.length > 0 ? phones : undefined,
				emails: emails.length > 0 ? emails : undefined,
				urls: contact.url
					? [
							{
								type: 'url',
								url: contact.url,
							},
					  ]
					: [],
			};
		});

		const payload: Record<string, unknown> = {
			name,
			url,
			description,
			status_id: statusId,
			contacts: transformedContacts,
			...transformedCustomFields,
		};

		const response = await closeApiCall({
			accessToken: context.auth.secret_text,
			method: HttpMethod.POST,
			resourceUri: '/lead/',
			body: payload,
		});

		return response;
	},
});

type ContactInfo = {
	name?: string;
	title?: string;
	officePhone?: string;
	mobilePhone?: string;
	homePhone?: string;
	directPhone?: string;
	faxPhone?: string;
	otherPhone?: string;
	officeEmail?: string;
	mobileEmail?: string;
	homeEmail?: string;
	directEmail?: string;
	faxEmail?: string;
	otherEmail?: string;
	url?: string;
};
