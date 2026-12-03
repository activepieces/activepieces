import { Client, GraphError } from '@microsoft/microsoft-graph-client';
import { tryCatch } from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from './microsoft-cloud';

export function createMSGraphClient(accessToken: string, cloud?: string | null): Client {
	return Client.initWithMiddleware({
		authProvider: {
			getAccessToken: () => Promise.resolve(accessToken),
		},
		baseUrl: getGraphBaseUrl(cloud),
	});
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
		.api(`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange`)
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

export async function getHeaders({
	accessToken,
	drivePath,
	workbookId,
	worksheetId,
	cloud,
}: {
	accessToken: string;
	drivePath: string;
	workbookId: string;
	worksheetId: string;
	cloud?: string | null;
}): Promise<{ headers: (string | number | boolean)[]; startColumnIndex: number }> {
	const client = createMSGraphClient(accessToken, cloud);
	const worksheetPath = `${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}`;

	const { data: response, error } = await tryCatch(() =>
		client.api(`${worksheetPath}/range(address='A1:ZZ1')/usedRange`).get()
	);
	if (error) {
		if (error instanceof GraphError && error.statusCode === 404) {
			await client.api(worksheetPath).get();
			return { headers: [], startColumnIndex: 0 };
		}
		throw error;
	}

	return {
		headers: response.values?.[0] ?? [],
		startColumnIndex: response.columnIndex ?? 0,
	};
}

export function createRowKeyer({
	headers,
	startColumnIndex,
}: {
	headers: unknown[];
	startColumnIndex: number;
}): (row: unknown[]) => Record<string, unknown> {
	const names = headers.map((header) => String(header ?? ''));
	const keys = names.reduce<string[]>((taken, name, index) => {
		const isLastWithName = names.lastIndexOf(name) === index;
		const columnLetter = numberToColumnName(startColumnIndex + index + 1);
		const key = isLastWithName ? name : uniqueColumnKey({ name, columnLetter, taken: [...names, ...taken] });
		return [...taken, key];
	}, []);
	return (row) => Object.fromEntries(keys.map((key, index) => [key, row[index] ?? null]));
}

function uniqueColumnKey({ name, columnLetter, taken }: { name: string; columnLetter: string; taken: string[] }): string {
	const key = name === '' ? columnLetter : `${name} (${columnLetter})`;
	return taken.includes(key) ? uniqueColumnKey({ name: key, columnLetter, taken }) : key;
}

export function normalizeRangeAddress(range: string): string {
	const address = range.trim().toUpperCase();
	if (!RANGE_ADDRESS.test(address)) {
		throw new Error('Invalid range format. Use A1 notation, such as "A1", "A1:C5", "A:C" or "2:5".');
	}
	return address;
}

const RANGE_ADDRESS = /^(\$?[A-Z]+\$?[1-9]\d*(:\$?[A-Z]+\$?[1-9]\d*)?|\$?[A-Z]+:\$?[A-Z]+|\$?[1-9]\d*:\$?[1-9]\d*)$/;
