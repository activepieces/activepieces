import {
	createAction,
	DropdownOption,
	DynamicPropsValue,
	OAuth2PropertyValue,
	Property,
} from '@activepieces/pieces-framework';
import { commonProps } from '../common/props';
import { getDrivePath, keyRowByHeaders } from '../common/helpers';
import { excelAuth } from '../auth';
import { getHeaders } from '../common/helpers';
import { FilterOperator, filterOperatorLabels } from '../common/constants';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { Client } from '@microsoft/microsoft-graph-client';
import { WorkbookRange } from '@microsoft/microsoft-graph-types';
import dayjs from 'dayjs';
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
			description: 'Counted from the first row read. Its values become keys.',
			required: false,
			width: 'half',
		}),
		firstDataRow: Property.Number({
			displayName: 'First Data Row',
			description: 'Counted from the first row read. Empty starts there.',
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

				const { headers: firstRow } = await getHeaders({
					accessToken: auth['access_token'],
					drivePath,
					workbookId: String(workbookId),
					worksheetId: String(worksheetId),
					cloud,
				});

				const filterColumnOptions: DropdownOption<number>[] = firstRow.map(
					(header, index) => ({
						label: String(header),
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
							description: 'For In List and Not in List, separate items with commas or give a JSON array.',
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

		let url = `${drivePath}/items/${workbookId}/workbook/worksheets/${encodeURIComponent(worksheetId)}/`;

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
		const rawRows: unknown[][] = response.values ?? rows;

		const filters = (filterConfig['filter'] as ColumnFilter[]) ?? [];
		const hasFilters = shouldApplyFilter && filters.length > 0;
		const columnOffset = hasFilters
			? (
					await getHeaders({
						accessToken: auth.access_token,
						drivePath,
						workbookId,
						worksheetId,
						cloud,
					})
			  ).startColumnIndex - (response.columnIndex ?? 0)
			: 0;

		const headerIdx = headerRow ? headerRow - 1 : -1;
		const dataStartIdx = firstDataRow ? firstDataRow - 1 : headerIdx + 1;
		const headers = headerIdx >= 0 ? rows[headerIdx] : null;

		const result = [];

		for (let i = dataStartIdx; i < rows.length; i++) {
			const row = rows[i];

			if (hasFilters && !evaluateFilters({ filters, row, rawRow: rawRows[i] ?? [], columnOffset })) {
				continue;
			}
			if (headers) {
				result.push(keyRowByHeaders({ headers, row, startColumnIndex: response.columnIndex ?? 0 }));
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

function evaluateFilters({
	filters,
	row,
	rawRow,
	columnOffset,
}: {
	filters: ColumnFilter[];
	row: unknown[];
	rawRow: unknown[];
	columnOffset: number;
}): boolean {
	return filters.every((filter) => {
		const { filterColumn: columnIndex, filterOperator: operator, filterValue: value } = filter;

		if (columnIndex === undefined || !operator) {
			return true;
		}

		const cellValue = row[Number(columnIndex) + columnOffset];
		const rawValue = rawRow[Number(columnIndex) + columnOffset];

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

			case FilterOperator.TEXT_IN_LIST: {
				const list = parseAndCoerceListAsArray(value)
				return list.some((item) =>
					toLowercaseIfCaseInsensitive(item, false) === toLowercaseIfCaseInsensitive(cellValue, false))
			}

			case FilterOperator.TEXT_NOT_IN_LIST: {
				const list = parseAndCoerceListAsArray(value)
				return !list.some((item) =>
					toLowercaseIfCaseInsensitive(item, false) === toLowercaseIfCaseInsensitive(cellValue, false),
				)
			}

			case FilterOperator.NUMBER_IS_GREATER_THAN:
				return toNumber(rawValue) > toNumber(value);

			case FilterOperator.NUMBER_IS_LESS_THAN:
				return toNumber(rawValue) < toNumber(value);

			case FilterOperator.NUMBER_IS_EQUAL_TO:
				return toNumber(rawValue) === toNumber(value);

			case FilterOperator.DATE_IS_AFTER:
				return isAfterDate(toDateInput(rawValue), value);

			case FilterOperator.DATE_IS_EQUAL:
				return isSameDate(toDateInput(rawValue), value);

			case FilterOperator.DATE_IS_BEFORE:
				return isBeforeDate(toDateInput(rawValue), value);

			case FilterOperator.DATE_IS_ON_OR_AFTER:
				return isSameOrAfterDate(toDateInput(rawValue), value);

			case FilterOperator.DATE_IS_ON_OR_BEFORE:
				return isSameOrBeforeDate(toDateInput(rawValue), value);

			default:
				return true;
		}
	});
}
function containsText(value: any, search: string): boolean {
	return String(value).toLowerCase().includes(search.toLowerCase());
}

function equalsText(value: any, search: string): boolean {
	return String(value).toLowerCase() === search.toLowerCase();
}

function toNumber(value: unknown): number {
	if (typeof value === 'number') {
		return value;
	}
	if (typeof value !== 'string' || value.trim() === '') {
		return NaN;
	}
	return Number(value);
}

function toDateInput(value: unknown): unknown {
	if (typeof value !== 'number') {
		return value;
	}
	const wholeDays = Math.floor(value);
	return dayjs(EXCEL_EPOCH)
		.add(wholeDays, 'day')
		.add(Math.round((value - wholeDays) * MS_PER_DAY), 'millisecond')
		.toDate();
}

function isValidDate(date: unknown): boolean {
	if (typeof date === 'string' || typeof date === 'number' || date instanceof Date) {
		return dayjs(date).isValid();
	}
	return false;
}

function isAfterDate(a: any, b: any): boolean {
	return isValidDate(a) && isValidDate(b) && dayjs(a).isAfter(dayjs(b));
}

function isSameDate(a: any, b: any): boolean {
	return isValidDate(a) && isValidDate(b) && dayjs(a).isSame(dayjs(b));
}

function isBeforeDate(a: any, b: any): boolean {
	return isValidDate(a) && isValidDate(b) && dayjs(a).isBefore(dayjs(b));
}

function isSameOrAfterDate(a: any, b: any): boolean {
	return isValidDate(a) && isValidDate(b) && dayjs(a).isSameOrAfter(dayjs(b));
}

function isSameOrBeforeDate(a: any, b: any): boolean {
	return isValidDate(a) && isValidDate(b) && dayjs(a).isSameOrBefore(dayjs(b));
}

function parseAndCoerceListAsArray(input: unknown): unknown[] {
	if (typeof input === 'string') {
		const commaList = input.split(',').map((item) => item.trim())
		try {
			const parsed = JSON.parse(input)
			return Array.isArray(parsed) ? parsed : commaList
		}
		catch (e) {
			return commaList
		}
	}
	return Array.isArray(input) ? input : [input]
}

function toLowercaseIfCaseInsensitive(text: unknown, caseSensitive: boolean | undefined): string {
	if (typeof text === 'string') {
		return caseSensitive ? text : text.toLowerCase()
	}
	const textAsString = JSON.stringify(text)
	return caseSensitive ? textAsString : textAsString.toLowerCase()
}

const EXCEL_EPOCH = '1899-12-30';
const MS_PER_DAY = 86_400_000;
