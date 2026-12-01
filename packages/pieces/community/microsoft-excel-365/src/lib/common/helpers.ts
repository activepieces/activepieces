import { Client, GraphError } from '@microsoft/microsoft-graph-client';
import { getGraphBaseUrl } from './microsoft-cloud';

export function createMSGraphClient(accessToken: string, cloud?: string | null): Client {
	return Client.initWithMiddleware({
		authProvider: {
			getAccessToken: () => Promise.resolve(accessToken),
		},
		baseUrl: getGraphBaseUrl(cloud),
	});
}

export function getStartCell(address: string | null | undefined): { row: number; column: number } {
	const match = address?.split('!').pop()?.match(/^\$?([A-Za-z]*)\$?(\d*)/);
	const letters = (match?.[1] ?? '').toUpperCase();
	const column = letters ? [...letters].reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0) - 1 : 0;
	return { row: match?.[2] ? Number(match[2]) : 1, column };
}

export function numberToColumnName(num: number): string {
	let columnName = '';
	while (num > 0) {
		const modulo = (num - 1) % 26;
		columnName = String.fromCharCode(65 + modulo) + columnName;
		num = Math.floor((num - modulo) / 26);
	}
	return columnName;
}

export async function getLastUsedRow(
	accessToken: string,
	drivePath: string,
	workbookId: string,
	worksheetId: string,
	cloud?: string | null,
): Promise<number> {
	const client = createMSGraphClient(accessToken, cloud);

	const response = await client
		.api(`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange(valuesOnly=true)`)
		.get();

	const usedRange = response.address.split('!')[1];
	const lastCell = usedRange.indexOf(':') != -1 ? usedRange.split(':')[1] : usedRange;
	const lastRow = parseInt(lastCell.match(/\d+/)[0], 10);

	return lastRow;
}

export function getDrivePath(storageSource: string, siteId?: string, documentId?: string): string {
	if (storageSource === 'onedrive') {
		return '/me/drive';
	}
	// for sharepoint ensure siteId and documentId are provided
	if (!siteId || !documentId) {
		throw new Error('please select SharePoint site and document library.');
	}
	return `/sites/${siteId}/drives/${documentId}`;
}

export async function getHeaders(
	accessToken: string,
	drivePath: string,
	workbookId: string,
	worksheetId: string,
	cloud?: string | null,
) {
	const client = createMSGraphClient(accessToken, cloud);
	const worksheetPath = `${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}`;
	const { headers } = await getHeaderRow({ client, worksheetPath });
	return headers;
}

export async function getHeaderRow({ client, worksheetPath }: { client: Client; worksheetPath: string }): Promise<{ headers: string[]; startColumn: number }> {
	try {
		const response = await client.api(`${worksheetPath}/range(address='A1:ZZ1')/usedRange`).get();
		return { headers: response.values?.[0] ?? [], startColumn: getStartCell(response.address).column };
	} catch (error) {
		if (error instanceof GraphError && error.statusCode === 404) {
			return { headers: [], startColumn: 0 };
		}
		throw error;
	}
}

export function normalizeRangeAddress({ range, allowWholeColumnsAndRows }: { range: string; allowWholeColumnsAndRows: boolean }): string {
	const address = range.trim().toUpperCase();
	if (CELL_RANGE.test(address) || (allowWholeColumnsAndRows && WHOLE_COLUMNS_OR_ROWS.test(address))) {
		return address;
	}
	throw new Error(
		allowWholeColumnsAndRows
			? 'Invalid range format. Please use A1 notation (e.g., "A1", "A1:C5", "A:C" or "2:5").'
			: 'Invalid range format. Please use A1 notation (e.g., "A1" or "A1:C5"). To read whole columns, use Get Worksheet Rows.',
	);
}

const CELL_RANGE = /^\$?[A-Z]+\$?[1-9]\d*(:\$?[A-Z]+\$?[1-9]\d*)?$/;
const WHOLE_COLUMNS_OR_ROWS = /^(\$?[A-Z]+:\$?[A-Z]+|\$?[1-9]\d*:\$?[1-9]\d*)$/;
