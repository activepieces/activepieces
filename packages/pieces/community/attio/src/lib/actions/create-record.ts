import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { attioApiCall } from '../common/client';
import { formatInputFields, objectFields, objectTypeIdDropdown } from '../common/props';
import { createRecordOutputSchema } from '../output-schemas';

export const createRecordAction = createAction({
	name: 'create_record',
	outputSchema: createRecordOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Record',
	description: 'Creates a record, such as a person, company or deal.',
	audience: 'human',
	aiMetadata: { description: 'Creates a new record (person, company, deal, or any custom object type) in Attio with the given attribute values. Choose this to add a brand-new CRM entity; the object type must be selected and its attributes supplied. Not idempotent — each call creates a separate record even with identical input.', idempotent: false },
	auth: attioAuth,
	props: {
		objectTypeId: objectTypeIdDropdown({
			displayName: 'Object',
			description: 'The type of record to create.',
			required: true,
		}),
		attributes: objectFields(),
	},
	async run(context) {
		const accessToken = context.auth.secret_text;
		const objectTypeId = context.propsValue.objectTypeId;
		const inputFields = context.propsValue.attributes ?? {};

		if (!objectTypeId) {
			throw new Error('Provided object type is invalid.');
		}

		const formattedFields = await formatInputFields(accessToken,'objects', objectTypeId, inputFields);

		// https://docs.attio.com/rest-api/endpoint-reference/records/create-a-record
		const response = await attioApiCall<{data:Record<string,any>}>({
			method: HttpMethod.POST,
			accessToken,
			resourceUri: `/objects/${objectTypeId}/records`,
			body: {
				data: {
					values: formattedFields,
				},
			},
		});

		return response.data;
	},
});
