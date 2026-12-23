import { staticListsDropdown } from '../common/props';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { contactListMemberships } from '../common/lists';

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
		const contactId = await contactListMemberships.findContactIdByEmail({ accessToken, email });
		if (contactId === undefined) {
			throw new Error(`No contact with email '${email}' was found. Unable to add unknown contact to list.`);
		}
		const { listId: resolvedListId, result } = await contactListMemberships.updateContactListMemberships({
			accessToken,
			listId,
			operation: 'add',
			recordIds: [contactId],
		});
		return contactListMemberships.toLegacyMembershipOutput({
			listId: resolvedListId,
			requestedIds: [contactId],
			changedIds: result.recordsIdsAdded,
			result,
		});
	},
});
