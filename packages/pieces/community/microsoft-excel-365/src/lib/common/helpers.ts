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

export function getStartColumnIndex(address: string | null | undefined): number {
	const letters = address?.split('!').pop()?.match(/^\$?([A-Za-z]+)/)?.[1];
	if (!letters) {
		return 0;
	}
	return [...letters.toUpperCase()].reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0) - 1;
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

	const { data: response, error } = await tryCatch(() =>
		client
			.api(
				`${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/range(address='A1:ZZ1')/usedRange`
			)
			.get()
	);
	if (error) {
		if (error instanceof GraphError && error.statusCode === 404) {
			return { headers: [], startColumnIndex: 0 };
		}
		throw error;
	}

	return {
		headers: response.values?.[0] ?? [],
		startColumnIndex: getStartColumnIndex(response.address),
	};
}
