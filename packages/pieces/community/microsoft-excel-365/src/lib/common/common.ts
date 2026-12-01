import { Property, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import {
	httpClient,
	HttpMethod,
	AuthenticationType,
	HttpRequest,
} from '@activepieces/pieces-common';
import { getGraphBaseUrl } from './microsoft-cloud';
import { isNil } from '@activepieces/pieces-framework';
import { excelAuth } from '../auth';
import { getDrivePath } from './helpers';

export const excelCommon = {
	getBaseUrl: (cloud?: string | null) => getGraphBaseUrl(cloud) + '/v1.0/me/drive',
	workbook_id: Property.Dropdown({
		auth: excelAuth,
		displayName: 'Workbook',
		required: true,
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please authenticate first',
				};
			}
			const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;
			const cloud = authProp.props?.['cloud'] as string | undefined;
			const workbooks: { id: string; name: string }[] = (
				await httpClient.sendRequest<{ value: { id: string; name: string }[] }>({
					method: HttpMethod.GET,
					url: `${excelCommon.getBaseUrl(cloud)}/items/root/search(q='.xlsx')?$select=id,name`,
					authentication: {
						type: AuthenticationType.BEARER_TOKEN,
						token: authProp['access_token'],
					},
				})
			).body.value;
			return {
				disabled: false,
				options: workbooks.map((workbook: { id: string; name: string }) => {
					return {
						label: workbook.name,
						value: workbook.id,
					};
				}),
			};
		},
		refreshers: [],
	}),
	worksheet_id: Property.Dropdown({
		auth: excelAuth,
		displayName: 'Worksheet',
		required: true,
		refreshers: ['workbook_id'],
		options: async ({ auth, workbook_id }) => {
			if (!auth || !workbook_id) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please select a workbook first',
				};
			}
			const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;
			const cloud = authProp.props?.['cloud'] as string | undefined;
			const worksheets: { id: string; name: string }[] = (
				await httpClient.sendRequest<{ value: { id: string; name: string }[] }>({
					method: HttpMethod.GET,
					url: `${excelCommon.getBaseUrl(cloud)}/items/${workbook_id}/workbook/worksheets?$select=id,name`,
					authentication: {
						type: AuthenticationType.BEARER_TOKEN,
						token: authProp['access_token'],
					},
				})
			).body.value;

			return {
				disabled: false,
				options: worksheets.map((worksheet: { id: string; name: string }) => {
					return {
						label: worksheet.name,
						value: worksheet.name,
					};
				}),
			};
		},
	}),
	table_id: Property.Dropdown({
		auth: excelAuth,
		displayName: 'Table',
		required: true,
		refreshers: ['workbook_id', 'worksheet_id'],
		options: async ({ auth, workbook_id, worksheet_id }) => {
			if (!auth || !workbook_id || !worksheet_id) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please select a workbook and worksheet first',
				};
			}
			const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;
			const cloud = authProp.props?.['cloud'] as string | undefined;
			const tables: { id: string; name: string }[] = (
				await httpClient.sendRequest<{ value: { id: string; name: string }[] }>({
					method: HttpMethod.GET,
					url: `${excelCommon.getBaseUrl(cloud)}/items/${workbook_id}/workbook/worksheets/${encodeURIComponent(String(worksheet_id))}/tables`,
					authentication: {
						type: AuthenticationType.BEARER_TOKEN,
						token: authProp['access_token'],
					},
				})
			).body.value;

			return {
				disabled: false,
				options: tables.map((table: { id: string; name: string }) => {
					return {
						label: table.name,
						value: table.id,
					};
				}),
			};
		},
	}),
	values: Property.DynamicProperties({
		auth: excelAuth,
		displayName: 'Values',
		description: 'The values to insert',
		required: true,
		refreshers: ['workbook_id', 'worksheet_id', 'first_row_headers'],
		props: async ({ auth, workbook_id, worksheet_id, first_row_headers }) => {
			if (
				!auth ||
				(workbook_id ?? '').toString().length === 0 ||
				(worksheet_id ?? '').toString().length === 0
			) {
				return {};
			}

			const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;

			if (!first_row_headers) {
				return {
					values: Property.Array({
						displayName: 'Values',
						required: true,
					}),
				};
			}
			const firstRow = await excelCommon.getHeaders(
				workbook_id as unknown as string,
				authProp['access_token'],
				worksheet_id as unknown as string
			);

			const properties: {
				[key: string]: any;
			} = {};
			for (const key in firstRow) {
				properties[key] = Property.ShortText({
					displayName: firstRow[key].toString(),
					description: firstRow[key].toString(),
					required: false,
					defaultValue: '',
				});
			}
			return properties;
		},
	}),
	tableValues: Property.DynamicProperties({
		auth: excelAuth,
		displayName: 'Values',
		description: 'One value per table column.',
		required: true,
		refreshers: ['storageSource','siteId','documentId','workbookId', 'worksheetId', 'tableId'],
		props: async ({ auth, storageSource, siteId, documentId, workbookId, worksheetId, tableId }) => {
			if (
				!auth ||
				(workbookId ?? '').toString().length === 0 ||
				(worksheetId ?? '').toString().length === 0 ||
				(tableId ?? '').toString().length === 0
			) {
				return {};
			}

			if (storageSource === 'sharepoint' && (!siteId || !documentId)) return {};

			const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;
			const drivePath = getDrivePath(storageSource as string, siteId as string, documentId as string);

			const headers = await excelCommon.getTableHeaders({
				drivePath,
				workbookId: String(workbookId),
				accessToken: authProp['access_token'],
				worksheetId: String(worksheetId),
				tableId: String(tableId),
				cloud: authProp.props?.['cloud'] as string | undefined,
			});

			const properties: {
				[key: string]: any;
			} = {};
			for (const key in headers) {
				properties[key] = Property.ShortText({
					displayName: headers[key].toString(),
					required: false,
					defaultValue: '',
				});
			}
			return properties;
		},
	}),
	parent_folder: Property.Dropdown({
		auth: excelAuth,
		displayName: 'Parent Folder',
		description: 'The parent folder to use',
		required: true,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please authenticate first',
				};
			}

			const authProp: OAuth2PropertyValue = auth as OAuth2PropertyValue;
			const cloud = authProp.props?.['cloud'] as string | undefined;

			const rootFolderId = 'root';
			const allFolders: { id: string; name: string }[] = await excelCommon.getAllFolders(
				rootFolderId,
				authProp['access_token'],
				'',
				cloud
			);
			allFolders.unshift({
				id: rootFolderId,
				name: '/',
			});

			return {
				disabled: false,
				options: allFolders.map((table: { id: string; name: string }) => {
					return {
						label: table.name,
						value: table.id,
					};
				}),
			};
		},
	}),
	getHeaders: async function (workbookId: string, accessToken: string, worksheetId: string, cloud?: string | null) {
		const response = await httpClient.sendRequest<{
			values: (string | number | boolean)[][];
		}>({
			method: HttpMethod.GET,
			url: `${excelCommon.getBaseUrl(cloud)}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange(valuesOnly=true)`,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: accessToken,
			},
		});

		return response.body.values?.[0] ?? [];
	},
	getTableHeaders: async function ({
		drivePath,
		workbookId,
		accessToken,
		worksheetId,
		tableId,
		cloud,
	}: {
		drivePath: string;
		workbookId: string;
		accessToken: string;
		worksheetId: string;
		tableId: string;
		cloud?: string | null;
	}): Promise<string[]> {
		const response = await httpClient.sendRequest<{ value: { name: string }[] }>({
			method: HttpMethod.GET,
			url: `${getGraphBaseUrl(cloud)}/v1.0${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/tables/${encodeURIComponent(tableId)}/columns`,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: accessToken,
			},
		});

		return response.body.value.map((column) => column.name);
	},
	getLastUsedRow: async function (
		workbookId: string,
		worksheetId: string,
		accessToken: string,
		cloud?: string | null
	): Promise<number> {
		const url = `${excelCommon.getBaseUrl(cloud)}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange`;

		const request: HttpRequest = {
			method: HttpMethod.GET,
			url: url,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: accessToken,
			},
		};

		const response = await httpClient.sendRequest(request);
		const usedRange = response.body['address'].split('!')[1];
		const lastCell = usedRange.indexOf(':') != -1 ? usedRange.split(':')[1] : usedRange;
		const lastRow = parseInt(lastCell.match(/\d+/)[0], 10);

		return lastRow;
	},
	getLastUsedColumn: async function (
		workbookId: string,
		worksheetId: string,
		accessToken: string,
		cloud?: string | null
	): Promise<string> {
		const url = `${excelCommon.getBaseUrl(cloud)}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange`;

		const request: HttpRequest = {
			method: HttpMethod.GET,
			url: url,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: accessToken,
			},
		};

		const response = await httpClient.sendRequest(request);
		const usedRange = response.body['address'].split('!')[1];
		const [, lastCell] = usedRange.split(':');
		const lastColumnLetter = lastCell.match(/[A-Z]+/)[0];

		return lastColumnLetter;
	},
	getAllRows: async function (
		workbookId: string,
		worksheetId: string,
		accessToken: string,
		drivePath?: string,
		cloudProp?: unknown
	): Promise<(string | number | boolean)[][]> {
		const cloud = typeof cloudProp === 'string' ? cloudProp : undefined;
		const basePath = drivePath
			? `${getGraphBaseUrl(cloud)}/v1.0${drivePath}`
			: excelCommon.getBaseUrl(cloud);
		const response = await httpClient.sendRequest<{
			values: (string | number | boolean)[][];
		}>({
			method: HttpMethod.GET,
			url: `${basePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/usedRange(valuesOnly=true)`,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: accessToken,
			},
		});

		return response.body['values'] ?? [];
	},
	uniqueHeaderKeys: function ({ headers, startColumn }: { headers: unknown[]; startColumn: number }): string[] {
		const texts = headers.map((header) => String(header ?? ''));
		return texts.reduce<string[]>((keys, text, index) => {
			if (!keys.includes(text) && text !== '__proto__') {
				return [...keys, text];
			}
			const letter = excelCommon.numberToColumnName(startColumn + index + 1);
			return [...keys, firstFreeName({ base: letter, taken: [...texts, ...keys] })];
		}, []);
	},
	numberToColumnName: function (num: number): string {
		let columnName = '';
		while (num > 0) {
			const modulo = (num - 1) % 26;
			columnName = String.fromCharCode(65 + modulo) + columnName;
			num = Math.floor((num - modulo) / 26);
		}
		return columnName;
	},
	getAllFolders: async function (
		folderId: string,
		authToken: string,
		currentPath: string,
		cloud?: string | null
	): Promise<{ id: string; name: string }[]> {
		const apiUrl = `${excelCommon.getBaseUrl(cloud)}/items/${folderId}/children?$filter=folder ne null`;
		const response = await httpClient.sendRequest<{
			value: { id: string; name: string; folder?: unknown }[];
		}>({
			url: apiUrl,
			method: HttpMethod.GET,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: authToken,
			},
		});

		if (!response.body || !response.body.value) {
			return [];
		}

		const folders = response.body.value.map((folder) => ({
			id: `${folder.id}`,
			name: `${currentPath}/${folder.name}`,
		}));
		let allSubFolders: { id: string; name: string }[] = [...folders];

		for (const folder of folders) {
			const subFolders = await excelCommon.getAllFolders(folder.id, authToken, folder.name, cloud);
			allSubFolders = allSubFolders.concat(subFolders);
		}
		return allSubFolders;
	},
};

export function valueFieldKeys({ headers, startColumn }: { headers: unknown[]; startColumn: number }): string[] {
	return valueFieldNames({ headers, startColumn }).map((name) => `${HEADER_KEY_PREFIX}${encodeURIComponent(name).replace(/\./g, '%2E')}`);
}

export function valuesToRow({
	values,
	headers,
	startColumn,
}: {
	values: Record<string, unknown>;
	headers: unknown[];
	startColumn: number;
}): unknown[] {
	const entries = Object.entries(values ?? {});
	if (entries.length === 0) {
		throw new Error('Values is empty. Fill in at least one column.');
	}
	const names = valueFieldNames({ headers, startColumn });
	const cells = entries.map(([key, value]) => ({ index: columnIndexForKey({ key, names }), value }));
	const row: unknown[] = new Array(Math.max(...cells.map((cell) => cell.index)) + 1).fill(null);
	cells.forEach((cell) => {
		row[cell.index] = cell.value;
	});
	return row;
}

function valueFieldNames({ headers, startColumn }: { headers: unknown[]; startColumn: number }): string[] {
	const named = headers.map((header, index) =>
		String(header ?? '') === '' ? excelCommon.numberToColumnName(startColumn + index + 1) : header,
	);
	return excelCommon.uniqueHeaderKeys({ headers: named, startColumn });
}

function columnIndexForKey({ key, names }: { key: string; names: string[] }): number {
	if (key.startsWith(HEADER_KEY_PREFIX)) {
		return headerIndex({ name: decodeURIComponent(key.slice(HEADER_KEY_PREFIX.length)), names });
	}
	if (/^\d+$/.test(key)) {
		return Number(key);
	}
	return headerIndex({ name: key, names });
}

function headerIndex({ name, names }: { name: string; names: string[] }): number {
	const index = names.indexOf(name);
	if (index === -1) {
		throw new Error(`Column "${name}" not found. Headers: ${names.join(', ')}`);
	}
	return index;
}

function firstFreeName({ base, taken }: { base: string; taken: string[] }): string {
	if (!taken.includes(base)) {
		return base;
	}
	let suffix = 2;
	while (taken.includes(`${base}_${suffix}`)) {
		suffix++;
	}
	return `${base}_${suffix}`;
}

const HEADER_KEY_PREFIX = 'h:';
