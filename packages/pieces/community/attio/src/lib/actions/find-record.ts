import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { formatInputFields, objectFields, objectTypeIdDropdown } from '../common/props';
import { attioApiCall, attioPaginatedApiCall, buildMembersMap, normalizeRecord } from '../common/client';
import { AttioRecordResponse } from '../common/types';
import { findRecordOutputSchema } from '../output-schemas';

export const findRecordAction = createAction({
	name: 'find_record',
	outputSchema: findRecordOutputSchema,
	classification: 'SEARCH',
	displayName: 'Find Record',
	description: 'Finds records by ID or by matching field values.',
	audience: 'human',
	aiMetadata: { description: 'Looks up records of a chosen Attio object type. Operates in two modes: supply a Record ID to fetch that exact record (all attribute filters are then ignored), or leave it empty and provide at least one attribute filter to query for matching records (fails when no filter is given). Use this to resolve a record before updating or referencing it. Read-only and idempotent.', idempotent: true },
	auth: attioAuth,
	props: {
		objectTypeId: objectTypeIdDropdown({
			displayName: 'Object',
			required: true,
		}),
		matchNote: Property.MarkDown({
			value: 'Fill a Record ID or at least one field. Records must match every field you fill, exactly.',
			variant: MarkdownVariant.INFO,
		}),
		recordId: Property.ShortText({
			displayName: 'Record ID',
			description: 'When filled, the field filters below are ignored.',
			placeholder: 'bf071e1f-6035-429d-b874-d83ea64ea13b',
			required: false,
		}),
		attributes: objectFields(true),
	},
	propertyGroups: [
		{
			key: 'object',
			display: 'section',
			label: 'Records to Search',
			icon: 'inbox',
			props: ['objectTypeId', 'matchNote'],
		},
		{
			key: 'by_id',
			display: 'section',
			label: 'Find by ID',
			icon: 'tag',
			props: ['recordId'],
		},
		{
			key: 'by_fields',
			display: 'section',
			label: 'Find by Fields',
			icon: 'filter',
			props: ['attributes'],
		},
	],
	async run(context) {
		const accessToken = context.auth.secret_text;
		const objectTypeId = context.propsValue.objectTypeId;
		const recordId = context.propsValue.recordId;

		if (!objectTypeId) {
			throw new Error('Provided object type is invalid.');
		}

		if (recordId) {
			const response = await attioApiCall<{ data: AttioRecordResponse }>({
				method: HttpMethod.GET,
				accessToken,
				resourceUri: `/objects/${objectTypeId}/records/${recordId}`,
			});
			const records = [response.data];
			const membersMap = await buildMembersMap(accessToken, records);
			return {
				found: true,
				result: records.map((r) => normalizeRecord(r, membersMap)),
			};
		}

		const inputFields = context.propsValue.attributes ?? {};
		const formattedFields = await formatInputFields(
			accessToken,
			'objects',
			objectTypeId,
			inputFields,
			true,
		);

		if (Object.keys(formattedFields).length === 0) {
			throw new Error('Provide a Record ID or at least one attribute filter.');
		}

		// https://docs.attio.com/rest-api/endpoint-reference/records/list-records
		const records = await attioPaginatedApiCall<AttioRecordResponse>({
			method: HttpMethod.POST,
			accessToken,
			resourceUri: `/objects/${objectTypeId}/records/query`,
			body: {
				filter: formattedFields,
			},
		});

		const membersMap = await buildMembersMap(accessToken, records);
		return {
			found: records.length > 0,
			result: records.map((r) => normalizeRecord(r, membersMap)),
		};
	},
});
