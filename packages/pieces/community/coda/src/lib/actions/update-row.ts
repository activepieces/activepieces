import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { codaAuth } from '../auth';
import { codaClient } from '../common/types';
import { codaProps } from '../common/ai-props';
import { docIdDropdown, tableIdDropdown, tableRowsDynamicProps } from '../common/props';
import { isNil } from '@activepieces/pieces-framework';
import { updateRowActionOutputSchema } from '../output-schemas';

export const updateRowAction = createAction({
	auth: codaAuth,
	name: 'update-row',
	classification: 'WRITE',
	displayName: 'Update Row',
	description: 'Updates an existing row in the selected table.',
	audience: 'human',
	aiMetadata: { description: 'Overwrite cell values on an existing Coda table row, identified by its row ID or a unique row name. Use when you already know which row to change; use Upsert Row instead when the row may not yet exist. Idempotent — repeating with the same values leaves the row in the same state.', idempotent: true },
	props: {
		docId: docIdDropdown,
		tableId: tableIdDropdown,
		rowIdOrName: codaProps.rowIdOrName(),
		info: Property.MarkDown({
			value: 'Fields left empty keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		rowData: tableRowsDynamicProps,
	},
	propertyGroups: [
		{ key: 'row', display: 'section', label: 'Row to update', icon: 'file', props: ['docId', 'tableId', 'rowIdOrName'] },
		{ key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['info', 'rowData'] },
	],
	outputSchema: updateRowActionOutputSchema,
	async run(context) {
		const { docId, tableId, rowIdOrName, rowData } = context.propsValue;
		const client = codaClient(context.auth);

		const cells = Object.entries(rowData ?? {})
			.filter(([, value]) => value !== undefined && value !== null && value !== '')
			.map(([columnId, value]) => ({
				column: columnId,
				value: value,
			}));

		if (cells.length === 0) {
			throw new Error('Provide at least one column value to update the row.');
		}

		const payload = {
			row: {
				cells: cells,
			},
		};

		const response = await client.updateRow(docId, tableId, rowIdOrName, payload, {
			disableParsing: false,
		});

		const rowId = response.id;

		if (isNil(rowId)) {
			throw new Error(`Unexpected error occured : ${JSON.stringify(response)}`);
		}

		return { rowId, requestId: response.requestId };
	},
});
