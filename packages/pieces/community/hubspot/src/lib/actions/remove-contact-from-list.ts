import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { staticListsDropdown } from '../common/props';
import { contactListMemberships } from '../common/lists';

export const removeContactFromListAction = createAction({
	auth: hubspotAuth,
	name: 'remove-contact-from-list',
	classification: 'WRITE',
	displayName: 'Remove Contact from List',
	description: 'Removes a contact from a static list by email.',
	audience: 'both',
	aiMetadata: {
		description:
			'Remove a contact, identified by email, from a specific static HubSpot list (this only works on static lists, not active/dynamic ones). Use to revoke list membership; it first resolves the email to a contact and errors if no such contact exists or if the contact was not a member of the list.',
		idempotent: false,
	},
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
			throw new Error(
				`No contact with email '${email}' was found. Unable to remove unknown contact from list.`,
			);
		}
		const { listId: resolvedListId, result } = await contactListMemberships.updateContactListMemberships({
			accessToken,
			listId,
			operation: 'remove',
			recordIds: [contactId],
		});
		if (result.recordIdsRemoved.length === 0) {
			throw new Error(
				`Contact with email '${email}' wasn't a member of list with id '${listId}'.`,
			);
		}
		return contactListMemberships.toLegacyMembershipOutput({
			listId: resolvedListId,
			requestedIds: [contactId],
			changedIds: result.recordIdsRemoved,
			result,
		});
	},
});
