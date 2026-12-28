import { propertyValue } from '../common/property-value';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';

import { Client } from '@hubspot/api-client';
import { standardObjectDynamicProperties } from '../common/props';
import { OBJECT_TYPE } from '../common/constants';
import { crmObjectOutputSchema } from '../output-schemas';


export const createOrUpdateContactAction = createAction({
	auth: hubspotAuth,
	name: 'create-or-update-contact',
	classification: 'WRITE',
	displayName: 'Create or Update Contact',
	description: 'Updates the contact with this email, or creates it if none exists.',
	audience: 'both',
	aiMetadata: { description: 'Upserts a contact keyed on email: updates the contact whose primary email matches (an update keyed on the email itself, not the lagging search index), otherwise creates a new one; if a parallel run created it first, the create conflict falls back to an update, and if HubSpot reports that another contact already holds the email (for example as a secondary email), that contact is updated. Use this safe-to-retry path when you want to set a contact by email without risking duplicates; use Create Contact when you specifically need a new record. Idempotent on the email key.', idempotent: true },
	outputSchema: crmObjectOutputSchema,
	propertyGroups: [
		{
			key: 'contact',
			display: 'section',
			label: 'Contact',
			icon: 'user',
			props: ['email'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Details',
			icon: 'text',
			props: ['objectProperties'],
		},
	],
	props: {
		email: Property.ShortText({
			displayName: 'Contact Email',
			description: 'Used to find the contact; a new one is created if none matches.',
			placeholder: 'jane@example.com',
			required: true,
		}),
		objectProperties: standardObjectDynamicProperties(OBJECT_TYPE.CONTACT, ['email']),
	},
	async run(context) {
		const email = context.propsValue.email;
		const objectProperties = context.propsValue.objectProperties ?? {};

		const contactProperties: Record<string, string> = {};

		// Add additional properties to the contactProperties object
		Object.entries(objectProperties).forEach(([key, value]) => {
			if (Array.isArray(value) && value.length === 0) {
				return;
			}
			contactProperties[key] = propertyValue.format({ name: key, value });
		});

		const client = new Client({ accessToken: getHubspotAccessToken(context.auth) });

		const updateByEmail = () =>
			client.crm.contacts.basicApi.update(email, { properties: contactProperties }, 'email');

		try {
			return await updateByEmail();
		} catch (error) {
			if (errorStatus(error) !== 404) {
				throw error;
			}
		}

		try {
			return await client.crm.contacts.basicApi.create({
				properties: { ...contactProperties, email },
			});
		} catch (error) {
			if (errorStatus(error) !== 409) {
				throw error;
			}
			try {
				return await updateByEmail();
			} catch (retryError) {
				if (errorStatus(retryError) !== 404) {
					throw retryError;
				}
			}
			const existingId = existingContactId(error);
			if (existingId === undefined) {
				throw error;
			}
			return await client.crm.contacts.basicApi.update(existingId, { properties: contactProperties });
		}
	},
});

function existingContactId(error: unknown): string | undefined {
	if (typeof error !== 'object' || error === null) {
		return undefined;
	}
	const body = 'body' in error ? error.body : undefined;
	const text = `${error instanceof Error ? error.message : ''} ${typeof body === 'string' ? body : JSON.stringify(body ?? '')}`;
	return /Existing ID: (\d+)/.exec(text)?.[1];
}

function errorStatus(error: unknown): number | undefined {
	if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'number') {
		return error.code;
	}
	return undefined;
}
