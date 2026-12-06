import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { codaAuth } from '../auth';
import { CodaPage, codaApi } from '../common/client';
import { codaProps } from '../common/ai-props';
import { listRowsActionOutputSchema } from '../output-schemas';

export const listRowsAction = createAction({
	auth: codaAuth,
	name: 'list_rows',
	classification: 'SEARCH',
	displayName: 'List Rows',
	description: 'Lists a table\'s rows one page at a time, optionally filtered by a column.',
	audience: 'both',
	aiMetadata: {
		description: 'Lists rows of a Coda table one page at a time, optionally only those whose column equals a value, with values keyed by column name. Use to find row IDs before Get Row, Update Row or Delete Rows; pass Next Page Token to continue. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		docId: codaProps.docId(),
		tableIdOrName: codaProps.tableIdOrName(),
		filterColumn: Property.ShortText({
			displayName: 'Filter Column',
			description: 'Only rows where this column equals Filter Value are returned.',
			placeholder: 'Status',
			required: false,
			width: 'half',
		}),
		filterValue: Property.ShortText({
			displayName: 'Filter Value',
			description: 'Required when Filter Column is set.',
			placeholder: 'Done',
			required: false,
			width: 'half',
		}),
		sortBy: Property.StaticDropdown({
			displayName: 'Sort By',
			required: false,
			defaultValue: 'natural',
			options: {
				disabled: false,
				options: [
					{ label: 'Table order', value: 'natural' },
					{ label: 'Oldest created first', value: 'createdAt' },
					{ label: 'Oldest updated first', value: 'updatedAt' },
				],
			},
		}),
		useColumnNames: Property.Checkbox({
			displayName: 'Use Column Names',
			description: 'When off, values are keyed by column ID, which survives renames.',
			required: false,
			defaultValue: true,
			width: 'half',
		}),
		valueFormat: Property.StaticDropdown({
			displayName: 'Value Format',
			description: 'Rich returns links, people and currency as objects.',
			required: false,
			defaultValue: 'simpleWithArrays',
			options: {
				disabled: false,
				options: [
					{ label: 'Simple, lists as arrays', value: 'simpleWithArrays' },
					{ label: 'Simple, lists as text', value: 'simple' },
					{ label: 'Rich objects', value: 'rich' },
				],
			},
		}),
		visibleOnly: Property.Checkbox({
			displayName: 'Visible Columns Only',
			description: 'Leave out hidden columns.',
			required: false,
			defaultValue: false,
			width: 'half',
		}),
		limit: codaProps.limit({ max: 500, defaultValue: 100 }),
		pageToken: codaProps.pageToken(),
	},
	propertyGroups: [
		{ key: 'table', display: 'section', label: 'Doc and table', icon: 'file', props: ['docId', 'tableIdOrName'] },
		{ key: 'filter', display: 'section', label: 'Filter', icon: 'filter', props: ['filterColumn', 'filterValue'] },
		{ key: 'output', display: 'section', label: 'Output', icon: 'sliders', props: ['sortBy', 'valueFormat', 'useColumnNames', 'visibleOnly', 'limit'] },
	],
	outputSchema: listRowsActionOutputSchema,
	async run(context) {
		const { docId, tableIdOrName, filterColumn, filterValue, sortBy, useColumnNames, valueFormat, visibleOnly, limit, pageToken } =
			context.propsValue;
		const column = filterColumn?.trim();
		if (column && (filterValue === undefined || filterValue === null)) {
			throw new Error('Filter Value is required when Filter Column is set.');
		}
		if (!column && filterValue !== undefined && filterValue !== null && filterValue !== '') {
			throw new Error('Filter Column is required when Filter Value is set.');
		}
		const page = await codaApi.request<CodaPage<unknown>>({
			token: context.auth.secret_text,
			method: HttpMethod.GET,
			path: `${codaApi.tablePath({ docId, tableIdOrName })}/rows`,
			operation: 'list rows',
			query: {
				query: column ? codaApi.buildRowQuery({ column, value: filterValue }) : undefined,
				sortBy: sortBy ?? 'natural',
				useColumnNames: useColumnNames !== false,
				valueFormat: valueFormat ?? 'simpleWithArrays',
				visibleOnly: visibleOnly === true ? true : undefined,
				limit: codaApi.validateLimit({ limit, max: 500 }),
				pageToken: pageToken?.trim(),
			},
		});
		return codaApi.toPageOutput(page);
	},
});
