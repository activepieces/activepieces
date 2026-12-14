import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { attioApiCall } from '../common/client';
import { formatInputFields, listFields, listIdDropdown } from '../common/props';
import { createEntryOutputSchema } from '../output-schemas';

export const updateEntryAction = createAction({
	name: 'update_entry',
	outputSchema: createEntryOutputSchema,
	classification: 'WRITE',
	displayName: 'Update List Entry',
	description: 'Updates a list entry. Fields left empty keep their current value.',
	audience: 'human',
	aiMetadata: { description: 'Updates the list-specific attribute values of an existing list entry, identified by its list and entry ID (multiselect values are appended). Choose this to change an entry already on a list rather than to add a record to a list. Idempotent for scalar values — re-applying the same values leaves the entry unchanged.', idempotent: true },
	auth: attioAuth,
	props: {
		listId: listIdDropdown({
			displayName: 'List',
			required: true,
		}),
		entryId: Property.ShortText({
			displayName: 'Entry ID',
			description: 'The entry ID, from a Find List Entry step or a list entry trigger.',
			placeholder: 'bf071e1f-6035-429d-b874-d83ea64ea13b',
			required: true,
		}),
		emptyFieldsNote: Property.MarkDown({
			value: 'Fields left empty keep their current value. Multi-select values are added to the existing ones.',
			variant: MarkdownVariant.INFO,
		}),
		attributes: listFields(false, true),
	},
	propertyGroups: [
		{
			key: 'entry',
			display: 'section',
			label: 'Entry to Update',
			icon: 'inbox',
			props: ['listId', 'entryId'],
		},
		{
			key: 'changes',
			display: 'section',
			label: 'Changes',
			icon: 'sliders',
			props: ['emptyFieldsNote', 'attributes'],
		},
	],
	async run(context) {
		const accessToken = context.auth.secret_text;
		const { listId, entryId } = context.propsValue;
		const inputFields = context.propsValue.attributes ?? {};

		if (!listId) {
			throw new Error('Provided list type is invalid.');
		}

		const formattedFields = await formatInputFields(accessToken, 'lists', listId, inputFields);

		// https://docs.attio.com/rest-api/endpoint-reference/entries/update-a-list-entry-append-multiselect-values
		const response = await attioApiCall<{data:Record<string,any>}>({
			method: HttpMethod.PATCH,
			accessToken,
			resourceUri: `/lists/${listId}/entries/${entryId}`,
			body: {
				data: {
					entry_values: formattedFields,
				},
			},
		});

		return response.data;
	},
});
