import { staticListsDropdown } from '../common/props';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { Client } from '@hubspot/api-client';
import { FilterOperatorEnum } from '../common/types';
import { resolveListId, updateListMemberships } from '../common/lists';

export const hubSpotListsAddContactAction = createAction({
	auth: hubspotAuth,
	name: 'add_contact_to_list',
	classification: 'WRITE',
	displayName: 'Add Contact to List',
	description: 'Adds a contact to a static list by email.',
	audience: 'both',
	aiMetadata: { description: 'Adds a contact, identified by email, to a chosen HubSpot static contact list. Use to enroll a known contact into a list for segmentation or workflow targeting; the list must be static (not dynamic/active). Idempotent: a contact already on the list stays a single member.', idempotent: true },
	propertyGroups: [
		{
			key: 'list',
			display: 'section',
			label: 'List',
			icon: 'users',
			props: ['listId'],
		},
		{
			key: 'contact',
			display: 'section',
			label: 'Contact',
			icon: 'user',
			props: ['email'],
		},
	],
	props: {
		listId: staticListsDropdown,
		email: Property.ShortText({
			displayName: 'Contact Email',
			placeholder: 'jane@example.com',
			required: true,
		}),
	},

	async run(context) {
		const { listId, email } = context.propsValue;

		const accessToken = getHubspotAccessToken(context.auth);
		const client = new Client({ accessToken });

		const contact = await client.crm.contacts.searchApi.doSearch({
			limit: 1,
			filterGroups: [
				{ filters: [{ propertyName: 'email', operator: FilterOperatorEnum.Eq, value: email }] },
			],
		});
		if (contact.results.length === 0) {
			throw new Error(`No contact with email '${email}' was found. Unable to add unknown contact to list.`);
		}

		const v3ListId = await resolveListId(accessToken, listId);
		return await updateListMemberships(accessToken, v3ListId, 'add', [contact.results[0].id]);
	},
});
