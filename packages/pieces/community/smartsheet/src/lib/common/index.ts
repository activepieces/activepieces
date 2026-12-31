import { DynamicPropsValue, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpError, HttpRequest, HttpMethod } from '@activepieces/pieces-common';
import crypto from 'crypto';
import { smartsheetAuth } from '../auth';

export const smartsheetCommon = {
	baseUrl: 'https://api.smartsheet.com/2.0',

	sheet_id: ({ required = true, description }: { required?: boolean; description?: string } = {}) =>
		Property.Dropdown({
			auth: smartsheetAuth,
			displayName: 'Sheet',
			description,
			required,
			refreshers: [],
			options: async ({ auth }) => {
				if (!auth) {
					return {
						disabled: true,
						placeholder: 'Connect your Smartsheet account first',
						options: [],
					};
				}

				try {
					const sheets = await listSheets(auth.secret_text);

					if (sheets.length === 0) {
						return {
							disabled: true,
							placeholder: 'No sheets found in this account',
							options: [],
						};
					}

					return {
						options: sheets.map((sheet: SmartsheetSheet) => ({
							value: sheet.id.toString(),
							label: sheet.name,
						})),
					};
				} catch (error) {
					return {
						disabled: true,
						placeholder: loadFailedText({ what: 'sheets', error }),
						options: [],
					};
				}
			},
		}),

	column_id:  Property.Dropdown({
		auth: smartsheetAuth,

		displayName: 'Column',
		description: 'Select a column',
		required: true,
		refreshers: ['sheet_id'],
		options: async ({ auth, sheet_id }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: '⚠️ Please authenticate with Smartsheet first',
					options: [],
				};
			}

			if (!sheet_id) {
				return {
					disabled: true,
					placeholder: '📋 Please select a sheet first',
					options: [],
				};
			}

			try {
				const columns = await getSheetColumns(
					auth.secret_text
,
					sheet_id as unknown as string,
				);

				if (columns.length === 0) {
					return {
						disabled: true,
						placeholder: '📄 No columns found in this sheet',
						options: [],
					};
				}

				return {
					options: columns.map((column: SmartsheetColumn) => ({
						value: column.id.toString(),
						label: column.title,
					})),
				};
			} catch (error) {
				return {
					disabled: true,
					placeholder: '❌ Failed to load columns - check your permissions',
					options: [],
				};
			}
		},
	}),

	// Dynamic cell properties based on column types
	cells: Property.DynamicProperties({
		auth: smartsheetAuth,
		displayName: 'Cells',
		description: 'Values for the columns of the sheet.',
		required: true,
		refreshers: ['sheet_id'],
		props: async ({ auth, sheet_id }) => {
			if (!auth || !sheet_id) return {};

			const fields: DynamicPropsValue = {};

			try {
				const columns = await getSheetColumns(
					auth.secret_text
,
					sheet_id as unknown as string,
				);

				if (columns.length === 0) {
					return {};
				}

				for (const column of columns) {
					if (!isWritableColumn(column)) {
						continue;
					}

					const baseProps = {
						displayName: column.title,
						required: false,
					};

					// Create cell properties based on column type
					switch (column.type) {
						case 'DATE':
						case 'ABSTRACT_DATETIME':
							fields[`column_${column.id}`] = Property.ShortText({
								...baseProps,
								description: 'Date as year-month-day.',
								placeholder: '2026-01-31',
							});
							break;
						case 'CHECKBOX':
							fields[`column_${column.id}`] = Property.StaticDropdown({
								...baseProps,
								options: {
									options: [
										{ label: 'Checked', value: 'true' },
										{ label: 'Unchecked', value: 'false' },
									],
								},
							});
							break;
						case 'PICKLIST':
							if (column.options && column.options.length > 0) {
								fields[`column_${column.id}`] = Property.StaticDropdown({
									...baseProps,
									options: {
										options: column.options.map((option) => ({
											label: option,
											value: option,
										})),
									},
								});
							} else {
								fields[`column_${column.id}`] = Property.ShortText({
									...baseProps,
								});
							}
							break;
						case 'CONTACT_LIST':
							fields[`column_${column.id}`] = Property.ShortText({
								...baseProps,
								description: 'Email address of the contact.',
								placeholder: 'jane@example.com',
							});
							break;
						case 'DURATION':
							fields[`column_${column.id}`] = Property.ShortText({
								...baseProps,
								placeholder: '4d 6h 30m',
							});
							break;
						default:
							fields[`column_${column.id}`] = Property.ShortText({
								...baseProps,
							});
							break;
					}
				}
				return fields;
			} catch (error) {
				console.error('Failed to fetch columns for dynamic properties:', error);
				return {
					load_error: Property.MarkDown({
						value: loadFailedText({ what: 'columns', error }),
						variant: MarkdownVariant.WARNING,
					}),
				};
			}
		},
	}),

	// Dynamic row selector
	row_id:  Property.Dropdown({
		auth: smartsheetAuth,

		displayName: 'Row',
		description: 'Lists up to 1,000 rows. For others, use a row ID from an earlier step.',
		required: true,
		refreshers: ['sheet_id'],
		options: async ({ auth, sheet_id }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: 'Connect your Smartsheet account first',
					options: [],
				};
			}

			if (!sheet_id) {
				return {
					disabled: true,
					placeholder: 'Select a sheet first',
					options: [],
				};
			}

			try {
				const sheet = await getSheet(auth.secret_text
, sheet_id as unknown as string);
				const rows = sheet.rows || [];

				if (rows.length === 0) {
					return {
						disabled: true,
						placeholder: 'No rows found in this sheet',
						options: [],
					};
				}

				return {
					disabled:false,
					options: rows.slice(0, 1000).map((row: SmartsheetRow) => {
						// Get the primary column value for display
						const primaryCell = row.cells?.find((cell: any) =>
							sheet.columns?.find((col: any) => col.id === cell.columnId && col.primary),
						);
						const displayValue = primaryCell?.displayValue || primaryCell?.value;

						return {
							value: row.id.toString(),
							label: displayValue ? `${displayValue} (Row ${row.rowNumber})` : `Row ${row.rowNumber}`,
						};
					}),
				};
			} catch (error) {
				return {
					disabled: true,
					placeholder: loadFailedText({ what: 'rows', error }),
					options: [],
				};
			}
		},
	}),

	// Dynamic sheet selector for hyperlinks
	hyperlink_sheet_id:  Property.Dropdown({
		auth: smartsheetAuth,

		displayName: 'Target Sheet',
		description: 'Select a sheet to link to',
		required: false,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: '⚠️ Please authenticate with Smartsheet first',
					options: [],
				};
			}

			try {
				const sheets = await listSheets(auth.secret_text
);

				if (sheets.length === 0) {
					return {
						disabled: true,
						placeholder: '📂 No sheets found in your account',
						options: [],
					};
				}

				return {
					options: sheets.map((sheet: SmartsheetSheet) => ({
						value: sheet.id.toString(),
						label: sheet.name,
					})),
				};
			} catch (error) {
				return {
					disabled: true,
					placeholder: '❌ Failed to load sheets - check your permissions',
					options: [],
				};
			}
		},
	}),

	// Dynamic report selector for hyperlinks
	hyperlink_report_id:  Property.Dropdown({
		auth: smartsheetAuth,

		displayName: 'Target Report',
		description: 'Select a report to link to',
		required: false,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: '⚠️ Please authenticate with Smartsheet first',
					options: [],
				};
			}

			try {
				const reports = await listReports(auth.secret_text
);

				if (reports.length === 0) {
					return {
						disabled: true,
						placeholder: '📊 No reports found in your account',
						options: [],
					};
				}

				return {
					options: reports.map((report: SmartsheetReport) => ({
						value: report.id.toString(),
						label: `${report.name}${report.isSummaryReport ? ' (Summary)' : ' (Row Report)'}`,
					})),
				};
			} catch (error) {
				return {
					disabled: true,
					placeholder: '❌ Failed to load reports - check your permissions',
					options: [],
				};
			}
		},
	}),

	// Dynamic column selector for search/filter operations
	search_columns: Property.MultiSelectDropdown({
		auth: smartsheetAuth,
		displayName: 'Search Columns',
		description: 'Select specific columns to search within (leave empty to search all columns)',
		required: false,
		refreshers: ['sheet_id'],
		options: async ({ auth, sheet_id }) => {
			if (!auth) {
				return {
					disabled: true,
					placeholder: '⚠️ Please authenticate with Smartsheet first',
					options: [],
				};
			}

			if (!sheet_id) {
				return {
					disabled: true,
					placeholder: '📋 Please select a sheet first',
					options: [],
				};
			}

			try {
				const columns = await getSheetColumns(
					auth.secret_text,
					sheet_id as unknown as string,
				);
				const searchableColumns = columns.filter(
					(column) => column.type?.toLowerCase() !== 'auto_number',
				);

				if (searchableColumns.length === 0) {
					return {
						disabled: true,
						placeholder: '📄 No searchable columns found in this sheet',
						options: [],
					};
				}

				return {
					options: searchableColumns.map((column: SmartsheetColumn) => ({
						value: column.id.toString(),
						label: `${column.title} (${column.type || 'unknown'})`,
					})),
				};
			} catch (error) {
				return {
					disabled: true,
					placeholder: '❌ Failed to load columns - check your permissions',
					options: [],
				};
			}
		},
	}),
};

// Interfaces
export interface SmartsheetSheet {
	id: number;
	name: string;
	accessLevel: string;
	permalink: string;
	createdAt: string;
	modifiedAt: string;
}

export interface SmartsheetColumn {
	id: number;
	index: number;
	title: string;
	type?: string;
	primary?: boolean;
	options?: string[];
	validation?: boolean;
	width?: number;
	hidden?: boolean;
	locked?: boolean;
	lockedForUser?: boolean;
	systemColumnType?: string;
	formula?: string;
	tags?: string[];
}

export interface SmartsheetCellInput {
	columnId: number;
	value: unknown;
	strict?: boolean;
}

export interface SmartsheetRow {
	id: number;
	rowNumber: number;
	siblingId?: number;
	expanded?: boolean;
	createdAt: string;
	modifiedAt: string;
	cells: SmartsheetCell[];
}

export interface SmartsheetCell {
	columnId: number;
	value?: any;
	displayValue?: string;
	formula?: string;
}

export interface SmartsheetAttachment {
	id: number;
	name: string;
	url: string;
	attachmentType: string;
	createdAt: string;
	createdBy: {
		name: string;
		email: string;
	};
}

export interface SmartsheetComment {
	id: number;
	text: string;
	createdAt: string;
	createdBy: {
		name: string;
		email: string;
	};
}

export interface SmartsheetReport {
	id: number;
	name: string;
	accessLevel: 'ADMIN' | 'COMMENTER' | 'EDITOR' | 'EDITOR_SHARE' | 'OWNER' | 'VIEWER';
	isSummaryReport: boolean;
	ownerId: number;
	createdAt: string;
	modifiedAt: string;
	permalink: string;
	owner?: string;
	totalRowCount?: number;
	version?: number;
}

export interface SmartsheetReportsResponse {
	pageNumber: number;
	pageSize: number | null;
	totalPages: number;
	totalCount: number;
	data: SmartsheetReport[];
}

// Helper functions
export async function buildCells({
	accessToken,
	sheetId,
	cells,
}: {
	accessToken: string;
	sheetId: string | undefined;
	cells: DynamicPropsValue;
}): Promise<SmartsheetCellInput[]> {
	const filledCells = Object.entries(cells).filter(
		([key, value]) =>
			key.startsWith('column_') && value !== undefined && value !== null && value !== '',
	);
	const hasNumber = filledCells.some(([, value]) => typeof value === 'number');
	const singleSelectIds = hasNumber && sheetId ? await getSingleSelectColumnIds({ accessToken, sheetId }) : [];

	return filledCells.map(([key, value]) => {
		const columnId = parseInt(key.replace('column_', ''));
		if (value === 'true' || value === 'false') {
			return { columnId, value, strict: false };
		}
		if (typeof value === 'number' && singleSelectIds.includes(columnId)) {
			return { columnId, value: String(value) };
		}
		return { columnId, value };
	});
}

async function getSingleSelectColumnIds({
	accessToken,
	sheetId,
}: {
	accessToken: string;
	sheetId: string;
}): Promise<number[]> {
	try {
		const columns = await getSheetColumns(accessToken, sheetId);
		return columns.filter((column) => column.type === 'PICKLIST').map((column) => column.id);
	} catch (error) {
		console.warn('Could not load the column types, sending numbers unchanged:', error);
		return [];
	}
}

function isWritableColumn(column: SmartsheetColumn): boolean {
	const isProjectEndDate =
		column.type === 'ABSTRACT_DATETIME' && (column.tags ?? []).includes('GANTT_END_DATE');
	return (
		!column.systemColumnType && !column.formula && column.type !== 'PREDECESSOR' && !isProjectEndDate
	);
}

function loadFailedText({ what, error }: { what: string; error: unknown }): string {
	const response = error instanceof HttpError ? error.response : undefined;
	if (response?.status === 401 || response?.status === 403) {
		return `Could not load ${what}. Check your connection.`;
	}
	if (response?.status === 429) {
		return `Could not load ${what}: too many requests. Wait a minute and try again.`;
	}
	const message = readVendorMessage(response?.body);
	return message ? `Could not load ${what}: ${message}` : `Could not load ${what}. Try again.`;
}

function readVendorMessage(body: unknown): string | undefined {
	if (typeof body !== 'object' || body === null || !('message' in body)) {
		return undefined;
	}
	return typeof body.message === 'string' && body.message.length > 0 ? body.message : undefined;
}

export async function listSheets(accessToken: string): Promise<SmartsheetSheet[]> {
	const request: HttpRequest = {
		method: HttpMethod.GET,
		url: `${smartsheetCommon.baseUrl}/sheets?includeAll=true`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
	};

	const response = await httpClient.sendRequest<{ data: SmartsheetSheet[] }>(request);
	return response.body.data;
}

export async function getSheet(accessToken: string, sheetId: string): Promise<any> {
	const request: HttpRequest = {
		method: HttpMethod.GET,
		url: `${smartsheetCommon.baseUrl}/sheets/${sheetId}?pageSize=1000`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
	};

	const response = await httpClient.sendRequest(request);
	return response.body;
}

export async function getSheetColumns(
	accessToken: string,
	sheetId: string,
): Promise<SmartsheetColumn[]> {
	const request: HttpRequest = {
		method: HttpMethod.GET,
		url: `${smartsheetCommon.baseUrl}/sheets/${sheetId}/columns?includeAll=true`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
	};

	const response = await httpClient.sendRequest<{ data: SmartsheetColumn[] }>(request);
	return response.body.data;
}

export async function addRowToSmartsheet(
	accessToken: string,
	sheetId: string,
	rowData: any,
	queryParams: any = {},
): Promise<SmartsheetRow> {
	// Build query string from parameters
	const queryString = new URLSearchParams();

	if (queryParams.allowPartialSuccess) {
		queryString.append('allowPartialSuccess', 'true');
	}
	if (queryParams.overrideValidation) {
		queryString.append('overrideValidation', 'true');
	}
	if (queryParams.accessApiLevel) {
		queryString.append('accessApiLevel', queryParams.accessApiLevel.toString());
	}

	const url = `${smartsheetCommon.baseUrl}/sheets/${sheetId}/rows${
		queryString.toString() ? '?' + queryString.toString() : ''
	}`;

	const request: HttpRequest = {
		method: HttpMethod.POST,
		url: url,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
		body: rowData,
	};

	const response = await httpClient.sendRequest<{ result: SmartsheetRow[] }>(request);
	return response.body.result[0];
}

export async function updateRowInSmartsheet(
	accessToken: string,
	sheetId: string,
	rowData: any,
	queryParams: any = {},
): Promise<SmartsheetRow> {
	// Build query string from parameters
	const queryString = new URLSearchParams();

	if (queryParams.allowPartialSuccess) {
		queryString.append('allowPartialSuccess', 'true');
	}
	if (queryParams.overrideValidation) {
		queryString.append('overrideValidation', 'true');
	}
	if (queryParams.accessApiLevel) {
		queryString.append('accessApiLevel', queryParams.accessApiLevel.toString());
	}

	const url = `${smartsheetCommon.baseUrl}/sheets/${sheetId}/rows${
		queryString.toString() ? '?' + queryString.toString() : ''
	}`;

	const request: HttpRequest = {
		method: HttpMethod.PUT,
		url: url,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
		body: rowData,
	};

	const response = await httpClient.sendRequest<{ result: SmartsheetRow[] }>(request);
	return response.body.result[0];
}

export async function getRowAttachments(
	accessToken: string,
	sheetId: string,
	rowId: string,
): Promise<SmartsheetAttachment[]> {
	const request: HttpRequest = {
		method: HttpMethod.GET,
		url: `${smartsheetCommon.baseUrl}/sheets/${sheetId}/rows/${rowId}/attachments`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
	};

	const response = await httpClient.sendRequest<{
		data: SmartsheetAttachment[];
	}>(request);
	return response.body.data || [];
}

export async function findSheetsByName(
	accessToken: string,
	name: string,
): Promise<SmartsheetSheet[]> {
	const sheets = await listSheets(accessToken);
	return sheets.filter((sheet) => sheet.name.toLowerCase().includes(name.toLowerCase()));
}

export async function listReports(
	accessToken: string,
	modifiedSince?: string,
): Promise<SmartsheetReport[]> {
	// Build query parameters
	const queryParams: any = {};
	if (modifiedSince) {
		queryParams.modifiedSince = modifiedSince;
	}

	const request: HttpRequest = {
		method: HttpMethod.GET,
		url: `${smartsheetCommon.baseUrl}/reports`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
		queryParams: Object.keys(queryParams).length > 0 ? queryParams : undefined,
	};

	const response = await httpClient.sendRequest<SmartsheetReportsResponse>(request);
	return response.body.data || [];
}

// Webhook management functions
export interface SmartsheetWebhook {
	id: number;
	name: string;
	callbackUrl: string;
	scope: string;
	scopeObjectId: number;
	events: string[];
	enabled: boolean;
	status: string;
	sharedSecret: string;
}

export async function subscribeWebhook(
	accessToken: string,
	webhookUrl: string,
	sheetId: string,
	webhookName: string,
): Promise<SmartsheetWebhook> {
	const request: HttpRequest = {
		method: HttpMethod.POST,
		url: `${smartsheetCommon.baseUrl}/webhooks`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
		body: {
			name: webhookName,
			callbackUrl: webhookUrl,
			scope: 'sheet',
			scopeObjectId: parseInt(sheetId),
			events: ['*.*'],
			version: 1,
		},
	};

	const response = await httpClient.sendRequest<{ result: SmartsheetWebhook }>(request);
	return response.body.result;
}

export async function enableWebhook(
	accessToken: string,
	webhookId: string,
): Promise<SmartsheetWebhook> {
	const request: HttpRequest = {
		method: HttpMethod.PUT,
		url: `${smartsheetCommon.baseUrl}/webhooks/${webhookId}`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
		body: {
			enabled: true,
		},
	};

	const response = await httpClient.sendRequest<{ result: SmartsheetWebhook }>(request);
	return response.body.result;
}

export async function unsubscribeWebhook(accessToken: string, webhookId: string): Promise<void> {
	const request: HttpRequest = {
		method: HttpMethod.DELETE,
		url: `${smartsheetCommon.baseUrl}/webhooks/${webhookId}`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
	};

	await httpClient.sendRequest(request);
}

export async function listWebhooks(accessToken: string): Promise<SmartsheetWebhook[]> {
	const request: HttpRequest = {
		method: HttpMethod.GET,
		url: `${smartsheetCommon.baseUrl}/webhooks`,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			'Content-Type': 'application/json',
		},
	};

	const response = await httpClient.sendRequest<{ data: SmartsheetWebhook[] }>(request);
	return response.body.data || [];
}


export interface WebhookInformation {
  webhookId: string;
  sharedSecret: string;
  webhookName: string;
}

export async function findOrCreateWebhook(
	accessToken: string,
	webhookUrl: string,
	sheetId: string,
	triggerIdentifier: string,
): Promise<SmartsheetWebhook> {
	const webhookName = `AP-${triggerIdentifier.slice(-8)}-Sheet${sheetId}`;

	const existingWebhooks = await listWebhooks(accessToken);
	const existingWebhook = existingWebhooks.find(
		(wh) => wh.callbackUrl === webhookUrl && wh.scopeObjectId.toString() === sheetId,
	);

	if (existingWebhook) {
		if (existingWebhook.name !== webhookName) {
			console.log(
				`Found existing webhook ${existingWebhook.id} with different name: ${existingWebhook.name}. Expected: ${webhookName}`,
			);
		}
		if (!existingWebhook.enabled || existingWebhook.status !== 'ENABLED') {
			return await enableWebhook(accessToken, existingWebhook.id.toString());
		}
		return existingWebhook;
	}

	const newWebhook = await subscribeWebhook(accessToken, webhookUrl, sheetId, webhookName);

	return await enableWebhook(accessToken, newWebhook.id.toString());
}
export function verifyWebhookSignature(
	webhookSecret?: string,
	webhookSignatureHeader?: string,
	webhookRawBody?: any,
): boolean {
	if (!webhookSecret || !webhookSignatureHeader || !webhookRawBody) {
		return false;
	}

	try {
		const hmac = crypto.createHmac('sha256', webhookSecret);
		hmac.update(webhookRawBody);
		const expectedSignature = hmac.digest('hex');

		return crypto.timingSafeEqual(
			Buffer.from(webhookSignatureHeader, 'hex'),
			Buffer.from(expectedSignature, 'hex'),
		);
	} catch (error) {
		return false;
	}
}

export async function getSheetRowDetails(
	accessToken: string,
	sheetId: string,
	rowId: string,
): Promise<SmartsheetRow | null> {
	try {
		const req: HttpRequest = {
			method: HttpMethod.GET,
			url: `${smartsheetCommon.baseUrl}/sheets/${sheetId}/rows/${rowId}`,
			headers: { Authorization: `Bearer ${accessToken}` },
		};
		const response = await httpClient.sendRequest<SmartsheetRow>(req);
		return response.body;
	} catch (e: any) {
		if (e.response?.status === 404) {
			console.log(`Row ${rowId} on sheet ${sheetId} not found during detail fetch.`);
			return null;
		}
		console.error(`Error fetching row ${rowId} from sheet ${sheetId}:`, e);
		throw e;
	}
}

export async function getAttachmentFullDetails(accessToken: string, sheetId: string, attachmentId: string): Promise<SmartsheetAttachment | null> {
	try {
		const req: HttpRequest = {
			method: HttpMethod.GET,
			url: `${smartsheetCommon.baseUrl}/sheets/${sheetId}/attachments/${attachmentId}`,
			headers: { 'Authorization': `Bearer ${accessToken}` }
		};
		const response = await httpClient.sendRequest<SmartsheetAttachment>(req);
		return response.body;
	} catch (e: any) {
		if (e.response?.status === 404) {
			console.log(`Attachment ${attachmentId} on sheet ${sheetId} not found.`);
			return null;
		}
		console.error(`Error fetching attachment ${attachmentId} from sheet ${sheetId}:`, e);
		throw e;
	}
}

export async function getCommentFullDetails({ accessToken, sheetId, commentId }: { accessToken: string; sheetId: string; commentId: string }): Promise<SmartsheetComment | null> {
	try {
		const req: HttpRequest = {
			method: HttpMethod.GET,
			url: `${smartsheetCommon.baseUrl}/sheets/${sheetId}/comments/${commentId}`,
			headers: { 'Authorization': `Bearer ${accessToken}` }
		};
		const response = await httpClient.sendRequest<SmartsheetComment>(req);
		return response.body;
	} catch (e: any) {
		if (e.response?.status === 404) {
			console.log(`Comment ${commentId} on sheet ${sheetId} not found.`);
			return null;
		}
		console.error(`Error fetching comment ${commentId} from sheet ${sheetId}:`, e);
		throw e;
	}
}