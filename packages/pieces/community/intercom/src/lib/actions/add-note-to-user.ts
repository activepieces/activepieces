import { intercomAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { intercomClient } from '../common';
import { noteOutputSchema } from '../output-schemas';

export const addNoteToUserAction = createAction({
	auth: intercomAuth,
	name: 'add-note-to-user',
	classification: 'WRITE',
	displayName: 'Add Note to Contact',
	description: 'Adds a note to the contact with this email.',
	audience: 'human',
	aiMetadata: { description: 'Add an internal note to a contact resolved by email address; errors if no contact matches, and when several contacts (users or leads) share the email it uses the first match, so prefer a unique email. Each call appends a new note, so it is not idempotent. This attaches a note to a contact, distinct from Add note to conversation which annotates a conversation thread.', idempotent: false },
	propertyGroups: [
		{ key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['email'] },
		{ key: 'note', display: 'section', label: 'Note', icon: 'text', props: ['body'] },
	],
	props: {
		email: Property.ShortText({
			displayName: 'Email',
			description: 'The first contact with exactly this email gets the note.',
			placeholder: 'jane@example.com',
			required: true,
		}),
		body: Property.LongText({
			displayName: 'Note',
			required: true,
		}),
	},
	outputSchema: noteOutputSchema,
	async run(context) {
		const client = await intercomClient(context.auth);

		const contactResponse = await client.contacts.search({
			query: {
				field: 'email',
				operator: '=',
				value: context.propsValue.email,
			},
		});

		if (contactResponse.data.length === 0) {
			throw new Error('Could not find user with this email address.');
		}

		const contactId = contactResponse.data[0].id;

		const noteResponse = await client.notes.create({
			contact_id: contactId,
			body: context.propsValue.body,
		});

        return noteResponse;
	},
});
