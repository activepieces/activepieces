import { createAction } from '@activepieces/pieces-framework';
import { codaAuth } from '../auth';
import { codaClient } from '../common/types';
import { codaProps } from '../common/ai-props';
import { docIdDropdown, tableIdDropdown } from '../common/props';
import { getRowActionOutputSchema } from '../output-schemas';

export const getRowAction = createAction({
	auth: codaAuth,
	name: 'get-row',
	classification: 'READ',
	displayName: 'Get Row',
	description: 'Gets one row by its ID or display-column value.',
	audience: 'human',
	aiMetadata: { description: 'Fetch one row from a Coda table by its row ID or unique row name, returning its cell values. Use when you already have a specific row identifier; use Find Row(s) instead to search by a column value. Read-only and idempotent.', idempotent: true },
	props: {
		docId: docIdDropdown,
		tableId: tableIdDropdown,
		rowIdOrName: codaProps.rowIdOrName(),
	},
	outputSchema: getRowActionOutputSchema,
	async run(context) {
		const { docId, tableId, rowIdOrName } = context.propsValue;
		const client = codaClient(context.auth);

		return await client.getRow(docId, tableId, rowIdOrName, {
			useColumnNames: true,
			valueFormat: 'simpleWithArrays',
		});
	},
});
