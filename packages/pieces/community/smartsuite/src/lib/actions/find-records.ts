import { Property, createAction } from '@activepieces/pieces-framework';
import { smartsuiteAuth } from '../auth';
import { smartsuiteCommon, transformRecordFields } from '../common/props';
import { smartSuiteApi } from '../common';
import { smartSuiteClient } from '../common/client';
import { smartSuiteInputs } from '../common/inputs';
import { outputSchemas } from '../output-schemas';

const HARD_MAX_RECORDS = 10_000;

export const findRecords = createAction({
	name: 'find_records',
	classification: 'SEARCH',
	displayName: 'Find Records',
	description: 'Finds records where a field equals a value.',
	audience: 'human',
	aiMetadata: {
		description: 'Finds SmartSuite records where one chosen field equals a value, keyed by field label. Agents should use List Records (by Table ID) with a filter instead. Read-only and idempotent.',
		idempotent: true,
	},
	auth: smartsuiteAuth,
	props: {
		solutionId: smartsuiteCommon.solutionId,
		tableId: smartsuiteCommon.tableId,
		searchField: smartsuiteCommon.tableFieldDropdown({ displayName: 'Search Field', required: true, width: 'half' }),
		searchValue: Property.ShortText({
			displayName: 'Search Value',
			description: 'Returns records whose field equals this value.',
			required: true,
			width: 'half',
		}),
		maxRecords: Property.Number({
			displayName: 'Max Records',
			description: 'Stop after this many matches. Empty returns up to 10,000.',
			required: false,
			display: 'stepper',
			min: 1,
			max: HARD_MAX_RECORDS,
			step: 1,
		}),
	},
	propertyGroups: [
		{ key: 'table', display: 'section', label: 'Table', icon: 'file', props: ['solutionId', 'tableId'] },
		{ key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['searchField', 'searchValue', 'maxRecords'] },
	],
	outputSchema: outputSchemas['findRecords'],
	async run({ auth, propsValue }) {
		const { tableId, searchField, searchValue } = propsValue;
		const maxRecords = smartSuiteInputs.integerInRange({
			value: propsValue.maxRecords,
			label: 'Max Records',
			min: 1,
			max: HARD_MAX_RECORDS,
			fallback: HARD_MAX_RECORDS,
		});
		const field = smartSuiteInputs.requireText({ value: searchField, label: 'Search Field' });
		const credentials = smartSuiteClient.credentialsOf(auth);
		const table = await smartSuiteApi.getTable({ credentials, tableId });
		const { items, hasMore } = await smartSuiteApi.collectRecords({
			credentials,
			tableId,
			filter: {
				operator: 'and',
				fields: [{ field, comparison: 'is', value: searchValue }],
			},
			maxRecords,
		});
		return {
			found: items.length > 0,
			result: items.map((record) => transformRecordFields({ tableSchema: table.structure, tableValues: record })),
			hasMore,
		};
	},
});
