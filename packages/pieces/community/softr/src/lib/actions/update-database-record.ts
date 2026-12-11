import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { SoftrAuth } from '../common/auth';
import { databaseIdHalfDropdown, recordIdField, tableFieldsForUpdate, tableIdHalfDropdown } from '../common/props';
import { softrRecords } from '../common/records';
import { softrOutputSchemas } from '../output-schemas';

export const updateDatabaseRecord = createAction({
	auth: SoftrAuth,
	name: 'updateDatabaseRecord',
	classification: 'WRITE',
	displayName: 'Update Database Record',
	description: 'Updates an existing database record.',
	audience: 'human',
	aiMetadata: {
		description:
			'Changes some fields of one existing Softr record by its record ID, using the table field form. Only the given fields change; empty values are skipped, so it cannot clear a field. Safe to retry.',
		idempotent: true,
	},
	props: {
		databaseId: databaseIdHalfDropdown,
		tableId: tableIdHalfDropdown,
		recordId: recordIdField,
		fieldsInfo: Property.MarkDown({
			value: 'Fields left empty keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		fields: tableFieldsForUpdate,
	},
	propertyGroups: [
		{ key: 'record', display: 'section', label: 'Record', icon: 'inbox', props: ['databaseId', 'tableId', 'recordId'] },
		{ key: 'fields', display: 'section', label: 'Fields', icon: 'text', props: ['fieldsInfo', 'fields'] },
	],
	outputSchema: softrOutputSchemas.record,
	async run({ auth, propsValue }) {
		const recordId = propsValue.recordId.trim();
		if (recordId.length === 0) {
			throw new Error('Record ID is required.');
		}
		if (Object.keys(softrRecords.compactFieldValues(propsValue.fields)).length === 0) {
			throw new Error('Provide a value for at least one field to update.');
		}
		return softrRecords.writeRecord({
			apiKey: auth.secret_text,
			databaseId: propsValue.databaseId,
			tableId: propsValue.tableId,
			recordId,
			fields: propsValue.fields,
		});
	},
});
