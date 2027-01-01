import { DropdownOption, Property } from '@activepieces/pieces-framework';
import { sheets as googleSheets } from '@googleapis/sheets';
import { drive as googleDrive } from '@googleapis/drive';
import { driveQuery } from './drive-query';
import {
	columnToLabel,
	createGoogleClient,
	getHeaderRow,
	googleSheetsAuth,
	GoogleSheetsAuthValue,
	googleSheetsCommon,
} from './common';
import { isNil } from '@activepieces/pieces-framework';

const createEmptyOptionList = (message: string) => {
	return {
		disabled: true,
		placeholder: message,
		options: [],
	};
};

export const includeTeamDrivesProp = ({ advanced = true }: { advanced?: boolean } = {}) =>
	Property.Checkbox({
		displayName: 'Include Shared Drives',
		description: 'Also include spreadsheets stored in shared drives.',
		defaultValue: false,
		required: false,
		advanced,
	});

export const spreadsheetIdProp = (displayName: string, description: string, required = true) =>
	Property.Dropdown({
		displayName,
		description,
		auth: googleSheetsAuth,
		required,
		refreshers: ['includeTeamDrives'],
		refreshOnSearch: true,
		options: async ({ auth, includeTeamDrives }, { searchValue }) => {
			if (!auth) {
				return createEmptyOptionList('Connect your account first');
			}

			const authValue = auth;

			const authClient = await createGoogleClient(authValue);

			const drive = googleDrive({ version: 'v3', auth: authClient });

			const q = ["mimeType='application/vnd.google-apps.spreadsheet'", 'trashed = false'];

			if (searchValue) {
				q.push(`name contains '${driveQuery.escapeLiteral(searchValue)}'`);
			}

			const response = await drive.files.list({
				q: q.join(' and '),
				pageSize: SPREADSHEET_DROPDOWN_PAGE_SIZE,
				orderBy: 'createdTime desc',
				fields: 'nextPageToken, files(id, name)',
				supportsAllDrives: true,
				includeItemsFromAllDrives: includeTeamDrives ? true : false,
				corpora: includeTeamDrives ? 'allDrives' : 'user',
			});

			const options: DropdownOption<string>[] = (response.data.files ?? []).flatMap((file) =>
				isNil(file.id) || isNil(file.name) ? [] : [{ label: file.name, value: file.id }],
			);

			return {
				disabled: false,
				placeholder: isNil(response.data.nextPageToken)
					? undefined
					: `Showing the first ${options.length} spreadsheets. Type to narrow the list.`,
				options,
			};
		},
	});

export const sheetIdProp = (displayName: string, description: string, required = true) =>
	Property.Dropdown({
		displayName,
		description,
		auth: googleSheetsAuth,
		required,
		refreshers: ['spreadsheetId'],
		options: async ({ auth, spreadsheetId }) => {
			if (!auth) {
				return createEmptyOptionList('Connect your account first');
			}

			if ((spreadsheetId ?? '').toString().length === 0) {
				return createEmptyOptionList('Select a spreadsheet first');
			}

			const authValue = auth as GoogleSheetsAuthValue;

			const authClient = await createGoogleClient(authValue);

			const sheets = googleSheets({ version: 'v4', auth: authClient });

			const response = await sheets.spreadsheets.get({
				spreadsheetId: spreadsheetId as unknown as string,
			});

			const sheetsData = response.data.sheets ?? [];

			const options: DropdownOption<number>[] = [];

			for (const sheet of sheetsData) {
				const title = sheet.properties?.title;
				const sheetId = sheet.properties?.sheetId;
				if (isNil(title) || isNil(sheetId)) {
					continue;
				}
				options.push({
					label: title,
					value: sheetId,
				});
			}

			return {
				disabled: false,
				options,
			};
		},
	});

export const commonProps = {
	spreadsheetId: spreadsheetIdProp('Spreadsheet', 'The spreadsheet to work in.'),
	sheetId: sheetIdProp('Worksheet', 'The tab inside that spreadsheet.'),
	includeTeamDrives: includeTeamDrivesProp(),
};

export const rowValuesProp = () =>
	Property.DynamicProperties({
		displayName: 'Values',
		description: 'The values to add',
		required: true,
		auth: googleSheetsAuth,
		refreshers: ['sheetId', 'spreadsheetId', 'first_row_headers'],
		props: async ({ auth, spreadsheetId, sheetId, first_row_headers }) => {
			if (
				!auth ||
				(spreadsheetId ?? '').toString().length === 0 ||
				(sheetId ?? '').toString().length === 0
			) {
				return {};
			}
			const sheet_id = Number(sheetId);
			const authValue = auth as GoogleSheetsAuthValue;

			const headers = await googleSheetsCommon.getHeaderRow({
				spreadsheetId: spreadsheetId as unknown as string,
				auth: authValue,
				sheetId: sheet_id,
			});

			if (!first_row_headers) {
				return {
					values: Property.Array({
						displayName: 'Row Values',
						required: true,
					}),
				};
			}
			const firstRow = headers ?? [];
			const properties: {
				[key: string]: any;
			} = {};

			for (let i = 0; i < firstRow.length; i++) {
				const label = columnToLabel(i);
				properties[label] = Property.ShortText({
					displayName: firstRow[i].toString(),
					required: false,
					defaultValue: '',
				});
			}
			return properties;
		},
	});

export const columnNameProp = () =>
	Property.Dropdown<string, true, typeof googleSheetsAuth>({
		displayName: 'Column Name',
		description: 'The name of the column to search in',
		required: true,
		auth: googleSheetsAuth,
		refreshers: ['sheetId', 'spreadsheetId'],
		options: async ({ auth, spreadsheetId, sheetId }) => {
			const spreadsheet_id = spreadsheetId as string;
			const sheet_id = Number(sheetId) as number;
			if (
				!auth ||
				(spreadsheet_id ?? '').toString().length === 0 ||
				(sheet_id ?? '').toString().length === 0
			) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Select a worksheet first',
				};
			}

			const sheetName = await googleSheetsCommon.findSheetName(auth, spreadsheet_id, sheet_id);

			if (!sheetName) {
				throw Error('Sheet not found in spreadsheet');
			}

			const headers = await getHeaderRow({
				spreadsheetId: spreadsheet_id,
				auth,
				sheetId: sheet_id,
			});

			const ret = [];

			const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

			if (isNil(headers)) {
				return {
					options: [],
					disabled: false,
				};
			}
			if (headers.length === 0) {
				const columnSize = headers.length;

				for (let i = 0; i < columnSize; i++) {
					ret.push({
						label: alphabet[i].toUpperCase(),
						value: alphabet[i],
					});
				}
			} else {
				let index = 0;
				for (let i = 0; i < headers.length; i++) {
					let value = 'A';
					if (index >= alphabet.length) {
						const firstLetter = alphabet[Math.floor(index / alphabet.length) - 1];
						const secondLetter = alphabet[index % alphabet.length];
						value = firstLetter + secondLetter;
					} else {
						value = alphabet[index];
					}

					ret.push({
						label: headers[i].toString(),
						value: value,
					});
					index++;
				}
			}
			return {
				options: ret,
				disabled: false,
			};
		},
	});

export const isFirstRowHeaderProp = () =>
	Property.Checkbox({
		displayName: 'First Row Contains Headers',
		description:
			'Enter values by column name instead of left to right.',
		required: false,
		defaultValue: false,
	});

export const hiddenStateProp = (description: string) =>
	Property.StaticDropdown<string, false>({
		displayName: 'Hidden',
		description: `${description} Leave empty or pick Leave unchanged to keep the current setting.`,
		required: false,
		options: {
			disabled: false,
			options: [
				{ label: 'Yes', value: 'yes' },
				{ label: 'No', value: 'no' },
				{ label: 'Leave unchanged', value: 'unchanged' },
			],
		},
	});

export const hiddenStateValue = (value: unknown): boolean | undefined => {
	const normalized = typeof value === 'string' ? value.trim().toLowerCase() : value;
	if (normalized === true || normalized === 'yes' || normalized === 'true') return true;
	if (normalized === false || normalized === 'no' || normalized === 'false') return false;
	return undefined;
};

const SPREADSHEET_DROPDOWN_PAGE_SIZE = 1000;
