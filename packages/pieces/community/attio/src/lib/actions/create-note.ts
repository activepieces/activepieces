import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { attioApiCall } from '../common/client';
import { objectTypeIdDropdown } from '../common/props';
import { attioCreateNoteOutputSchema } from '../output-schemas';

export const createNoteAction = createAction({
	name: 'create_note',
	outputSchema: attioCreateNoteOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Note',
	description: 'Adds a note to a record.',
	audience: 'human',
	aiMetadata: { description: 'Creates a note attached to a specific record, with a title and body content interpreted as either plaintext or markdown. Requires the parent object type, the parent record ID, and the note text. Not idempotent — each call appends another note to the record.', idempotent: false },
	auth: attioAuth,
	propertyGroups: [
		{ key: 'attach', display: 'section', label: 'Attach To', icon: 'paperclip', props: ['parentObject', 'parentRecordId'] },
		{ key: 'note', display: 'section', label: 'Note', icon: 'text', props: ['title', 'format', 'content'] },
	],
	props: {
		parentObject: objectTypeIdDropdown({
			displayName: 'Object',
			description: 'The type of record the note goes on.',
			required: true,
		}),
		parentRecordId: Property.ShortText({
			displayName: 'Record ID',
			description: "The ID from the record's URL in Attio, or from an earlier step.",
			placeholder: 'bf071e1f-6035-429d-b874-d83ea64ea13b',
			required: true,
		}),
		title: Property.ShortText({
			displayName: 'Title',
			description: "Shown as the note's heading.",
			required: true,
		}),
		format: Property.StaticDropdown({
			displayName: 'Format',
			display: 'cards',
			required: true,
			defaultValue:'plaintext',
			options: {
				disabled: false,
				options: [
					{ label: 'Plain Text', value: 'plaintext', description: 'As typed', icon: 'text' },
					{ label: 'Markdown', value: 'markdown', description: 'Formatted', icon: 'markdown' },
				],
			},
		}),
		content: Property.LongText({
			displayName: 'Content',
			description: 'Write Markdown here when Format is Markdown.',
			required: true,
		}),
	},
	async run(context) {
		const accessToken = context.auth.secret_text;
		const { parentObject, parentRecordId, title, format, content } = context.propsValue;

		const body: Record<string, unknown> = {
			parent_object: parentObject,
			parent_record_id: parentRecordId,
			title,
			format,
			content,
		};

		// https://docs.attio.com/rest-api/endpoint-reference/notes/create-a-note
		const response = await attioApiCall<{ data: Record<string, unknown> }>({
			method: HttpMethod.POST,
			accessToken,
			resourceUri: '/notes',
			body: { data: body },
		});

		return response.data;
	},
});
