import { hubspotAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { staticListsDropdown } from '../common/props';
import { contactListMemberships } from '../common/lists';

export const removeContactFromListAction = createAction({
	auth: hubspotAuth,
	name: 'remove-contact-from-list',
	classification: 'WRITE',
	displayName: 'Remove Contact from List',
	description:
		'Removes a contact from a static list by email. If the contact is already not in the list, the step still succeeds and returns alreadyNotInList: true.',
	audience: 'both',
	aiMetadata: {
		description:
			'Remove a contact, identified by email, from a specific static HubSpot list (this only works on static lists, not active/dynamic ones). Use to revoke list membership; it first resolves the email to a contact and errors if no such contact exists or the list is not found. Safe to retry: a contact that is already not in the list is not an error, the step succeeds with alreadyNotInList: true and updated empty.',
		idempotent: true,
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
		const prepared = await contactListMemberships.prepare({ auth: context.auth, listId, email });
		if (prepared.contactId === undefined) {
			throw new Error(
				`No contact with email '${email}' was found. Unable to remove unknown contact from list.`,
			);
		}
		const result = await contactListMemberships.updateMemberships({
			client: prepared.client,
			listId: prepared.listId,
			operation: 'remove',
			recordIds: [prepared.contactId],
		});
		if (result.recordIdsMissing.includes(prepared.contactId)) {
			throw new Error(
				`HubSpot reported contact ${prepared.contactId} (${email}) as missing, so it was not removed from list '${prepared.listId}'.`,
			);
		}
		const output = contactListMemberships.toLegacyMembershipOutput({
			listId: prepared.listId,
			requestedIds: [prepared.contactId],
			changedIds: result.recordIdsRemoved,
			result,
			invalidEmails: [],
		});
		return { ...output, alreadyNotInList: !result.recordIdsRemoved.includes(prepared.contactId) };
	},
});
