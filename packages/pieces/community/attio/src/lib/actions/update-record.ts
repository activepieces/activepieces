import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { attioApiCall } from '../common/client';
import { formatInputFields, objectFields, objectTypeIdDropdown } from '../common/props';
import { createRecordOutputSchema } from '../output-schemas';

export const updateRecordAction = createAction({
	name: 'update_record',
	outputSchema: createRecordOutputSchema,
	classification: 'WRITE',
	displayName: 'Update Record',
	description: 'Updates a record. Fields left empty keep their current value.',
	audience: 'human',
	aiMetadata: { description: 'Updates an existing record in a given Attio object type by record ID, overwriting the supplied attribute values (multiselect values are appended). Choose this when you already know the record ID and want to change its fields. Idempotent — re-applying the same values leaves the record in the same state.', idempotent: true },
	auth: attioAuth,
	props: {
		objectTypeId: objectTypeIdDropdown({
			displayName: 'Object',
			description: 'The type of record to update.',
			required: true,
		}),
		recordId: Property.ShortText({
			displayName: 'Record ID',
			description: "The ID from the record's URL in Attio, or from an earlier step.",
			placeholder: 'bf071e1f-6035-429d-b874-d83ea64ea13b',
			required: true,
		}),
		emptyFieldsNote: Property.MarkDown({
			value: 'Fields left empty keep their current value. Multi-select values are added to the existing ones.',
			variant: MarkdownVariant.INFO,
		}),
		attributes: objectFields(false, true),
	},
	propertyGroups: [
		{
			key: 'record',
			display: 'section',
			label: 'Record to Update',
			icon: 'inbox',
			props: ['objectTypeId', 'recordId'],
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
		const recordId = context.propsValue.recordId;
		const objectTypeId = context.propsValue.objectTypeId;
		const inputFields = context.propsValue.attributes ?? {};

		if (!objectTypeId) {
			throw new Error('Provided object type is invalid.');
		}
		const formattedFields = await formatInputFields(accessToken,'objects', objectTypeId, inputFields);

		// https://docs.attio.com/rest-api/endpoint-reference/records/update-a-record-append-multiselect-values
		const response = await attioApiCall<{data:Record<string,any>}>({
			method: HttpMethod.PATCH,
			accessToken,
			resourceUri: `/objects/${objectTypeId}/records/${recordId}`,
			body: {
				data: {
					values: formattedFields,
				},
			},
		});

		return response.data;
	},
});
