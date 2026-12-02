import { createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { excelAuth } from '../auth';
import { objectToArray } from '../common/common';
import { commonProps } from '../common/props';
import { createMSGraphClient, getHeaders, getLastUsedRow, numberToColumnName } from '../common/helpers';
import { WorkbookRange } from '@microsoft/microsoft-graph-types';

export const appendRowAction = createAction({
	auth: excelAuth,
	name: 'append_row',
	classification: 'WRITE',
	description: 'Add a row of values below the last used row.',
	audience: 'both',
	aiMetadata: { description: 'Append a new row of values immediately after the last used row of a worksheet. Pick this to add data without specifying a target cell; values can be mapped by header (when the first row holds headers) or written positionally. Not idempotent: each run inserts an additional row.', idempotent: false },
	displayName: 'Append Row to Worksheet',
	propertyGroups: [
		{
			key: 'workbook',
			display: 'section',
			label: 'Workbook',
			icon: 'file',
			props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId'],
		},
		{
			key: 'new_row',
			display: 'section',
			label: 'New Row',
			icon: 'text',
			props: ['isFirstRowHeaders', 'values'],
		},
	],
	props: {
		storageSource: commonProps.storageSource,
		siteId: commonProps.siteId,
		documentId: commonProps.documentId,
		workbookId: commonProps.workbookId,
		worksheetId: commonProps.worksheetId,
		isFirstRowHeaders: commonProps.isFirstRowHeaders,
		values: commonProps.worksheetValues,
	},
	async run({ propsValue, auth }) {
		const { workbookId, worksheetId, storageSource, siteId, documentId } = propsValue;
		const values = propsValue.isFirstRowHeaders
			? objectToArray(propsValue['values'])
			: Object.values(propsValue['values'])[0];

		if (!values?.length) {
			throw new Error(
				propsValue.isFirstRowHeaders
					? 'No values to write. Fill in at least one value. If row 1 of the worksheet is blank, turn off First Row Contains Headers.'
					: 'No values to write. Fill in at least one value.'
			);
		}
		const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

		if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
			throw new Error('please select SharePoint site and document library.');
		}

		const drivePath =
			storageSource === 'onedrive' ? '/me/drive' : `/sites/${siteId}/drives/${documentId}`;

		const lastUsedRow = await getLastUsedRow(
			auth.access_token,
			drivePath,
			workbookId,
			worksheetId,
			cloud
		);

		const startColumnIndex = propsValue.isFirstRowHeaders
			? (
					await getHeaders({
						accessToken: auth.access_token,
						drivePath,
						workbookId,
						worksheetId,
						cloud,
					})
			  ).startColumnIndex
			: 0;
		const firstColumn = numberToColumnName(startColumnIndex + 1);
		const lastUsedColumn = numberToColumnName(startColumnIndex + Object.values(values).length);

		const rangeFrom = `${firstColumn}${lastUsedRow + 1}`;
		const rangeTo = `${lastUsedColumn}${lastUsedRow + 1}`;
		const insertedRowNumber = lastUsedRow + 1;

		const client = createMSGraphClient(auth.access_token, cloud);

		const response: WorkbookRange = await client
			.api(
				`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/range(address='${rangeFrom}:${rangeTo}')`
			)
			.patch({
				values: [values],
			});

		return {
			row: insertedRowNumber,
			...response,
		};
	},
});
