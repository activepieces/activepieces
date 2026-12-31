import { closeMappers } from '../common/mappers';
import { closeOutputSchemas } from '../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { closeAuth } from '../auth';
import { CloseCRMContact } from '../common/types';
import { customFields, leadId } from '../common/props';
import { CloseApiError, closeApiCall } from '../common/client';

export const createContact = createAction({
	auth: closeAuth,
	name: 'create_contact',
	classification: 'WRITE',
	displayName: 'Create Contact',
	description: 'Creates a contact in Close, on a lead or a new one.',
	audience: 'human',
	aiMetadata: {
		description: 'Creates a new contact attached to an existing lead in Close CRM, with optional phones, emails, URL, and custom fields. Use to add a person to a known lead. Requires the target lead ID and a contact name. Not idempotent; each call creates a new contact and repeating produces duplicates.',
		idempotent: false,
	},
	outputSchema: closeOutputSchemas.raw.contact,
	props: {
		lead_id: leadId({ description: 'Empty: a new lead named after the contact.' }),
		name: Property.ShortText({
			displayName: 'Name',
			required: true,
			placeholder: 'Jane Doe',
			width: 'half',
		}),
		title: Property.ShortText({
			displayName: 'Job Title',
			required: false,
			placeholder: 'Head of Sales',
			width: 'half',
		}),
		officePhone: Property.ShortText({
			displayName: 'Office Phone',
			required: false,
			placeholder: '+1 555 010 0100',
			width: 'half',
		}),
		mobilePhone: Property.ShortText({
			displayName: 'Mobile Phone',
			required: false,
			placeholder: '+1 555 010 0100',
			width: 'half',
		}),
		homePhone: Property.ShortText({
			displayName: 'Home Phone',
			required: false,
			placeholder: '+1 555 010 0100',
			width: 'half',
		}),
		directPhone: Property.ShortText({
			displayName: 'Direct Phone',
			required: false,
			placeholder: '+1 555 010 0100',
			width: 'half',
		}),
		faxPhone: Property.ShortText({
			displayName: 'Fax Phone',
			required: false,
			placeholder: '+1 555 010 0100',
			width: 'half',
		}),
		otherPhone: Property.ShortText({
			displayName: 'Other Phone',
			required: false,
			placeholder: '+1 555 010 0100',
			width: 'half',
		}),
		officeEmail: Property.ShortText({
			displayName: 'Office Email',
			required: false,
			placeholder: 'jane@company.com',
			width: 'half',
		}),
		homeEmail: Property.ShortText({
			displayName: 'Home Email',
			required: false,
			placeholder: 'jane@company.com',
			width: 'half',
		}),
		directEmail: Property.ShortText({
			displayName: 'Direct Email',
			required: false,
			placeholder: 'jane@company.com',
			width: 'half',
		}),
		otherEmail: Property.ShortText({
			displayName: 'Other Email',
			required: false,
			placeholder: 'jane@company.com',
			width: 'half',
		}),
		url: Property.ShortText({
			displayName: 'Website',
			required: false,
			placeholder: 'https://company.com',
		}),
		customFields: customFields('contact'),
	},
	propertyGroups: [
		{
			key: 'contact',
			display: 'section',
			label: 'Contact',
			icon: 'user',
			props: ['lead_id', 'name', 'title'],
		},
		{
			key: 'phones',
			display: 'section',
			label: 'Phone numbers',
			icon: 'send',
			props: ['officePhone', 'mobilePhone', 'homePhone', 'directPhone', 'faxPhone', 'otherPhone'],
		},
		{
			key: 'emails',
			display: 'section',
			label: 'Email addresses',
			icon: 'inbox',
			props: ['officeEmail', 'homeEmail', 'directEmail', 'otherEmail'],
		},
		{
			key: 'more',
			display: 'section',
			label: 'More details',
			icon: 'sliders',
			props: ['url', 'customFields'],
		},
	],
	async run(context) {
		const {
			lead_id,
			name,
			title,
			officeEmail,
			officePhone,
			otherEmail,
			otherPhone,
			mobilePhone,
			homeEmail,
			url,
			homePhone,
			directEmail,
			directPhone,
			faxPhone,
		} = context.propsValue;

		const customFields = context.propsValue.customFields ?? {};

		const transformedCustomFields = Object.fromEntries(
			Object.entries(customFields)
				.filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && v.length === 0))
				.map(([key, value]) => [`custom.${key}`, value]),
		);

		const payload: Partial<CloseCRMContact> = {
			lead_id: lead_id as string,
			title: title,
			name: name,
			...transformedCustomFields,
			phones: [],
			emails: [],
			urls: [],
		};

		// Add emails if present
		if (officeEmail) payload.emails?.push({ email: officeEmail.trim(), type: 'office' });
		if (otherEmail) payload.emails?.push({ email: otherEmail.trim(), type: 'other' });
		if (homeEmail) payload.emails?.push({ email: homeEmail.trim(), type: 'home' });
		if (directEmail) payload.emails?.push({ email: directEmail.trim(), type: 'direct' });

		// Add phones if present
		if (officePhone) payload.phones?.push({ phone: officePhone.trim(), type: 'office' });
		if (otherPhone) payload.phones?.push({ phone: otherPhone.trim(), type: 'other' });
		if (mobilePhone) payload.phones?.push({ phone: mobilePhone.trim(), type: 'mobile' });
		if (homePhone) payload.phones?.push({ phone: homePhone.trim(), type: 'home' });
		if (directPhone) payload.phones?.push({ phone: directPhone.trim(), type: 'direct' });
		if (faxPhone) payload.phones?.push({ phone: faxPhone.trim(), type: 'fax' });

		if (url) payload.urls?.push({ url, type: 'url' });

		try {
			const response = await closeApiCall({
				accessToken: context.auth.secret_text,
				method: HttpMethod.POST,
				resourceUri: '/contact/',
				body: payload,
			});

			return closeMappers.withCustomMap({ objectType: 'contact', record: response });
		} catch (error) {
			if (error instanceof CloseApiError && error.status === 404) {
				throw new Error(`Lead not found with ID: ${lead_id}. ${error.message}`);
			}
			throw error;
		}
	},
});
