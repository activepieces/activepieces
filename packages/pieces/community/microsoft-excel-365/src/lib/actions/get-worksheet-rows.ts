import {
	createAction,
	DropdownOption,
	DynamicPropsValue,
	OAuth2PropertyValue,
	Property,
} from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import { getDrivePath } from '../common/helpers';
import { excelAuth } from '../auth';
import { getHeaders } from '../common/helpers';
import { excelCommon } from '../common/common';
import { FilterOperator, filterOperatorLabels } from '../common/constants';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { Client } from '@microsoft/microsoft-graph-client';
import { WorkbookRange } from '@microsoft/microsoft-graph-types';
import dayjs, { Dayjs } from 'dayjs';
import isSameOrAfter from 'dayjs/plugin/isSameOrAfter';
import isSameOrBefore from 'dayjs/plugin/isSameOrBefore';

dayjs.extend(isSameOrAfter);
dayjs.extend(isSameOrBefore);

	export const getWorksheetRowsAction = createAction({
		auth: excelAuth,
		name: 'get_worksheet_rows',
		classification: 'SEARCH',
		description: 'Retrieve rows from a worksheet, optionally filtered.',
		audience: 'both',
		aiMetadata: { description: 'Read rows from a worksheet — either a specific A1-notation range or the entire used range — with optional header-row keying and column filters (text/number/date comparisons, in-list, exists). Use for general worksheet reads; for a defined Excel table use Get Table Rows, or Get Cells in Range for a fixed block. Read-only and idempotent.', idempotent: true },
		displayName: 'Get Worksheet Rows',
		propertyGroups: [
			{
				key: 'workbook',
				display: 'section',
				label: 'Workbook',
				icon: 'file',
				props: ['storageSource', 'siteId', 'documentId', 'workbookId', 'worksheetId'],
			},
			{
				key: 'rows',
				display: 'section',
				label: 'Rows',
				icon: 'markdown',
				props: ['range', 'headerRow', 'firstDataRow'],
			},
			{
				key: 'filter',
				display: 'section',
				label: 'Filter',
				icon: 'filter',
				props: ['useFilter'],
			},
		],
		props: {
			storageSource: commonProps.storageSource,
			siteId: commonProps.siteId,
			documentId: commonProps.documentId,
			workbookId: commonProps.workbookId,
			worksheetId: commonProps.worksheetId,
		range: Property.ShortText({
			displayName: 'Range',
			description: 'Cells in A1 notation. Empty reads every used cell.',
			placeholder: 'A1:C10',
			required: false,
		}),
		headerRow: Property.Number({
			displayName: 'Header Row',
			description: 'Row number in the sheet. Its values become keys.',
			required: false,
			width: 'half',
		}),
		firstDataRow: Property.Number({
			displayName: 'First Data Row',
			description: 'Row number in the sheet. Empty starts after the Header Row.',
			required: false,
			width: 'half',
		}),
		useFilter: Property.Checkbox({
			displayName: 'Filter Rows',
			description: 'Return only rows that match every condition.',
			required: false,
			defaultValue: false,
			reveals: ['filterList'],
		}),
		filterList: Property.DynamicProperties({
			displayName: 'Conditions',
			refreshers: ['workbookId', 'worksheetId', 'useFilter', 'storageSource', 'siteId', 'documentId'],
			required: false,
			auth: excelAuth,
			props: async ({ auth, useFilter, worksheetId, workbookId, storageSource, siteId, documentId }) => {
				if (!auth || !useFilter || !workbookId || !worksheetId) return {};

				if (storageSource === 'sharepoint' && (!siteId || !documentId)) return {};

				const drivePath = getDrivePath(storageSource as string, siteId as string, documentId as string);

				const fields: DynamicPropsValue = {};
				const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;

				const firstRow = await getHeaders(
					auth['access_token'],
					drivePath,
					workbookId as unknown as string,
					worksheetId as unknown as string,
					cloud
				);

				const filterColumnOptions: DropdownOption<number>[] = firstRow.map(
					(header:string, index:number) => ({
						label: header as string,
						value: index,
					})
				);

				const filterOperatorOptions: DropdownOption<string>[] = Object.entries(
					filterOperatorLabels
				).map(([operator, label]) => ({
					label,
					value: operator as string,
				}));

				fields['filter'] = Property.Array({
					displayName: 'Filter',
					required: false,
					properties: {
						filterColumn: Property.StaticDropdown({
							displayName: 'Filter Column',
							required: false,
							options: {
								disabled: false,
								options: filterColumnOptions,
							},
						}),
						filterOperator: Property.StaticDropdown({
							displayName: 'Filter Operator',
							required: false,
							options: {
								disabled: false,
								options: filterOperatorOptions,
							},
						}),
						filterValue: Property.ShortText({
							displayName: 'Filter Value',
							description: 'For In List, separate values with commas. For dates, use YYYY-MM-DD.',
							required: false,
						}),
					},
				});

				return fields;
			},
		}),
	},
	async run({ propsValue, auth }) {
		const { storageSource, siteId, documentId, workbookId, worksheetId } = propsValue;
		const range = propsValue['range'];
		const headerRow = propsValue['headerRow'];
		const firstDataRow = propsValue['firstDataRow'];
		const shouldApplyFilter = propsValue['useFilter'];
		const filterConfig = propsValue['filterList'] ?? {};

		if (storageSource === 'sharepoint' && (!siteId || !documentId)) {
			throw new Error('please select SharePoint site and document library.');
		}
		const drivePath = getDrivePath(storageSource, siteId as string, documentId as string);

		const worksheetPath = `${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/`;
		let url = worksheetPath;

		if (!range) {
			url += 'usedRange(valuesOnly=true)';
		} else {
			url += `range(address = '${range}')`;
		}

		const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
		const client = Client.initWithMiddleware({
			authProvider: {
				getAccessToken: () => Promise.resolve(auth.access_token),
			},
			baseUrl: getGraphBaseUrl(cloud),
		});

		const response: WorkbookRange = await client.api(url).get();

		const rows = response.text as any[][];
		if (!rows || rows.length === 0) return [];
		const valueRows = (response.values ?? []) as unknown[][];

		const filters = (filterConfig['filter'] as ColumnFilter[]) ?? [];
		const hasFilters = shouldApplyFilter && filters.length > 0;

		const start = getStartCell(response.address);
		const headerIdx = headerRow ? headerRow - start.row : -1;
		const dataStartIdx = Math.max(0, firstDataRow ? firstDataRow - start.row : headerIdx + 1);
		const columnOffset = hasFilters
			? (await getHeaderStartColumn({ client, worksheetPath })) - start.column
			: 0;
		const rowFilters = filters.map((filter) =>
			typeof filter.filterColumn === 'number'
				? { ...filter, filterColumn: filter.filterColumn + columnOffset }
				: filter,
		);
		const headers = headerIdx >= 0 ? rows[headerIdx] : null;
		const headerKeys = headers ? excelCommon.uniqueHeaderKeys({ headers, startColumn: start.column }) : null;

		const result = [];

		for (let i = dataStartIdx; i < rows.length; i++) {
			const row = rows[i];

			if (hasFilters && !evaluateFilters({ filters: rowFilters, textRow: row, valueRow: valueRows[i] ?? [] })) {
				continue;
			}
			if (headerKeys) {
				result.push(Object.fromEntries(headerKeys.map((key, j) => [key, row[j]])));
			} else {
				result.push(row);
			}
		}

		return result;
	},
});

type ColumnFilter = {
	filterColumn?: number;
	filterOperator?: FilterOperator;
	filterValue?: string;
};

function getStartCell(address: string | null | undefined): { row: number; column: number } {
	const match = address?.split('!').pop()?.match(/^\$?([A-Za-z]*)\$?(\d*)/);
	const letters = (match?.[1] ?? '').toUpperCase();
	const column = letters ? [...letters].reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0) - 1 : 0;
	return { row: match?.[2] ? Number(match[2]) : 1, column };
}

async function getHeaderStartColumn({ client, worksheetPath }: { client: Client; worksheetPath: string }): Promise<number> {
	const headerRange: WorkbookRange = await client
		.api(`${worksheetPath}range(address='A1:ZZ1')/usedRange`)
		.select('address')
		.get();
	return getStartCell(headerRange.address).column;
}

function evaluateFilters({ filters, textRow, valueRow }: { filters: ColumnFilter[]; textRow: unknown[]; valueRow: unknown[] }): boolean {
	return filters.every((filter) => {
		const { filterColumn: columnIndex, filterOperator: operator, filterValue: value } = filter;

		if (columnIndex === undefined || !operator) {
			return true;
		}

		const cellValue = textRow[columnIndex];
		const rawValue = valueRow[columnIndex];

		if (operator === FilterOperator.EXISTS) {
			return cellValue !== undefined && cellValue !== null && cellValue !== '';
		}

		if (operator === FilterOperator.DOES_NOT_EXIST) {
			return cellValue === undefined || cellValue === null || cellValue === '';
		}

		if (value === undefined) {
			return true;
		}

		switch (operator) {
			case FilterOperator.TEXT_CONTAINS:
				return containsText(cellValue, value);

			case FilterOperator.TEXT_DOES_NOT_CONTAIN:
				return !containsText(cellValue, value);

			case FilterOperator.TEXT_EXACTLY_MATCHES:
				return equalsText(cellValue, value);

			case FilterOperator.TEXT_DOES_NOT_EXACTLY_MATCH:
				return !equalsText(cellValue, value);

			case FilterOperator.TEXT_IN_LIST:
				return isInList({ cell: cellValue, value });

			case FilterOperator.TEXT_NOT_IN_LIST:
				return !isInList({ cell: cellValue, value });

			case FilterOperator.NUMBER_IS_GREATER_THAN:
				return matchNumber({ cell: rawValue, value, test: (cell, target) => cell > target });

			case FilterOperator.NUMBER_IS_LESS_THAN:
				return matchNumber({ cell: rawValue, value, test: (cell, target) => cell < target });

			case FilterOperator.NUMBER_IS_EQUAL_TO:
				return matchNumber({ cell: rawValue, value, test: (cell, target) => cell === target });

			case FilterOperator.DATE_IS_AFTER:
				return matchDate({ cell: rawValue, value, test: (cell, target) => cell.isAfter(target) });

			case FilterOperator.DATE_IS_EQUAL:
				return matchDate({ cell: rawValue, value, test: (cell, target) => cell.isSame(target) });

			case FilterOperator.DATE_IS_BEFORE:
				return matchDate({ cell: rawValue, value, test: (cell, target) => cell.isBefore(target) });

			case FilterOperator.DATE_IS_ON_OR_AFTER:
				return matchDate({ cell: rawValue, value, test: (cell, target) => cell.isSameOrAfter(target) });

			case FilterOperator.DATE_IS_ON_OR_BEFORE:
				return matchDate({ cell: rawValue, value, test: (cell, target) => cell.isSameOrBefore(target) });

			default:
				return true;
		}
	});
}

function containsText(value: unknown, search: string): boolean {
	return String(value).toLowerCase().includes(search.toLowerCase());
}

function equalsText(value: unknown, search: string): boolean {
	return String(value).toLowerCase() === search.toLowerCase();
}

function isInList({ cell, value }: { cell: unknown; value: string }): boolean {
	const cellText = toLowercaseIfCaseInsensitive(cell, false);
	return parseList(value).some((item) => toLowercaseIfCaseInsensitive(item, false) === cellText);
}

function parseList(input: string): unknown[] {
	try {
		const parsed: unknown = JSON.parse(input);
		return Array.isArray(parsed) ? parsed : [parsed];
	} catch {
		return input.split(',').map((item) => item.trim()).filter((item) => item !== '');
	}
}

function matchNumber({ cell, value, test }: { cell: unknown; value: string; test: (cell: number, target: number) => boolean }): boolean {
	const cellNumber = toNumber(cell);
	const target = toNumber(value);
	return cellNumber !== null && target !== null && test(cellNumber, target);
}

function toNumber(value: unknown): number | null {
	if (typeof value === 'number') {
		return Number.isFinite(value) ? value : null;
	}
	if (typeof value !== 'string') {
		return null;
	}
	const trimmed = value.replace(/,/g, '').trim();
	if (trimmed === '') {
		return null;
	}
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : null;
}

function matchDate({ cell, value, test }: { cell: unknown; value: string; test: (cell: Dayjs, target: Dayjs) => boolean }): boolean {
	const cellDate = toDate(cell);
	const target = toDate(value);
	return cellDate !== null && target !== null && test(cellDate, target);
}

function toDate(value: unknown): Dayjs | null {
	if (typeof value === 'number') {
		return excelSerialToDate(value);
	}
	if (typeof value !== 'string' || value.trim() === '') {
		return null;
	}
	const dayFirst = value.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
	if (dayFirst && Number(dayFirst[1]) > 12) {
		return dayjs(new Date(Number(dayFirst[3]), Number(dayFirst[2]) - 1, Number(dayFirst[1])));
	}
	const parsed = dayjs(value);
	return parsed.isValid() ? parsed : null;
}

function excelSerialToDate(serial: number): Dayjs {
	const utc = new Date(Math.round((serial - EXCEL_EPOCH_OFFSET_DAYS) * 86400) * 1000);
	return dayjs(new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds()));
}

function toLowercaseIfCaseInsensitive(text: unknown, caseSensitive: boolean | undefined): string {
	if (typeof text === 'string') {
		return caseSensitive ? text : text.toLowerCase()
	}
	const textAsString = JSON.stringify(text)
	return caseSensitive ? textAsString : textAsString.toLowerCase()
}

const EXCEL_EPOCH_OFFSET_DAYS = 25569;
