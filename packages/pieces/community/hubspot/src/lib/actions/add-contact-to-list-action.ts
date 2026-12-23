import { staticListsDropdown } from '../common/props';
import { createAction, Property } from '@activepieces/pieces-framework';
import { hubspotAuth } from '../auth';
import { contactListMemberships } from '../common/lists';

export const hubSpotListsAddContactAction = createAction({
	auth: hubspotAuth,
	name: 'add_contact_to_list',
	classification: 'WRITE',
	displayName: 'Add Contact to List',
	description:
		'Adds a contact to a static list by email. If no contact has that email, nothing is added and the email is returned in invalidEmails.',
	audience: 'both',
	aiMetadata: { description: 'Adds a contact, identified by email, to a chosen HubSpot static contact list. Use to enroll a known contact into a list for segmentation or workflow targeting; the list must be static (not dynamic/active). Idempotent: a contact already on the list stays a single member and is returned in discarded. If no contact has that email, nothing is added and the email is returned in invalidEmails.', idempotent: true },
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
			return contactListMemberships.toLegacyMembershipOutput({
				listId: prepared.listId,
				requestedIds: [],
				changedIds: [],
				result: { recordsIdsAdded: [], recordIdsRemoved: [], recordIdsMissing: [] },
				invalidEmails: [email.trim()],
			});
		}
		const result = await contactListMemberships.updateMemberships({
			client: prepared.client,
			listId: prepared.listId,
			operation: 'add',
			recordIds: [prepared.contactId],
		});
		if (result.recordIdsMissing.includes(prepared.contactId)) {
			throw new Error(
				`HubSpot could not add contact ${prepared.contactId} (${email}) to list '${prepared.listId}': it reported the record as missing.`,
			);
		}
		return contactListMemberships.toLegacyMembershipOutput({
			listId: prepared.listId,
			requestedIds: [prepared.contactId],
			changedIds: result.recordsIdsAdded,
			result,
			invalidEmails: [],
		});
	},
});
