import crypto from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { ApFile, AppConnectionType, InputPropertyMap, StaticPropsValue } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { addRowToSheet } from '../src/lib/actions/add-row-to-sheet';
import { attachFileToRow } from '../src/lib/actions/attach-file-to-row';
import { findSheetByName } from '../src/lib/actions/find-sheet-by-name';
import { updateRow } from '../src/lib/actions/update-row';
import { smartsheetCommon } from '../src/lib/common';
import { newAttachmentTrigger } from '../src/lib/triggers/new-attachment-trigger';
import { newCommentTrigger } from '../src/lib/triggers/new-comment-trigger';
import { updatedRowTrigger } from '../src/lib/triggers/updated-row-trigger';

const BASE = 'https://api.smartsheet.com/2.0';
const auth = { type: AppConnectionType.SECRET_TEXT, secret_text: 'test-token' } as const;

const columns = [
	{ id: 1, title: 'Task', type: 'TEXT_NUMBER' },
	{ id: 2, title: 'Priority', type: 'PICKLIST', options: ['1', '2', '3'] },
	{ id: 3, title: 'Start Date', type: 'ABSTRACT_DATETIME', tags: ['GANTT_START_DATE'] },
	{ id: 4, title: 'End Date', type: 'ABSTRACT_DATETIME', tags: ['GANTT_END_DATE'] },
	{ id: 5, title: 'Total', type: 'TEXT_NUMBER', formula: '=[Priority]@row * 2' },
	{ id: 6, title: 'Predecessors', type: 'PREDECESSOR', tags: ['GANTT_PREDECESSOR'] },
	{ id: 7, title: 'Created', type: 'DATETIME', systemColumnType: 'CREATED_DATE' },
	{ id: 8, title: 'Finish', type: 'DATE', tags: ['GANTT_END_DATE'] },
];

const findSheetsDefaults = {
	sheet_name: undefined,
	exact_match: false,
	access_level_filter: undefined,
	created_date_range: undefined,
	paging_note: undefined,
	include_all: false,
	page: 1,
	page_size: 100,
	sort_by: 'name',
	access_api_level: '0',
	include_sheet_version: false,
	include_source_info: false,
};

afterEach(() => {
	vi.restoreAllMocks();
});

function context<Props extends InputPropertyMap>({ propsValue }: { propsValue: StaticPropsValue<Props> }) {
	return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function mockApi({ respond }: { respond: (request: HttpRequest) => unknown }) {
	return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
		const result = respond(request);
		if (result instanceof Error) {
			throw result;
		}
		return { status: 200, headers: {}, body: result };
	});
}

function httpError({ status, message }: { status: number; message?: string }): HttpError {
	return new HttpError({}, { status, responseBody: message ? { errorCode: 1, message } : undefined });
}

function sheetApi(request: HttpRequest): unknown {
	return request.url.includes('/columns') ? { data: columns } : { result: [{ id: 10 }] };
}

describe('row values', () => {
	it('sends a number mapped into a single-select column as text', async () => {
		const spy = mockApi({ respond: sheetApi });
		await updateRow.run(
			context<typeof updateRow.props>({
				propsValue: { sheet_id: '99', row_id: '10', changes_note: undefined, cells: { column_2: 3 } },
			}),
		);
		expect(spy.mock.calls[1][0].body).toEqual([{ id: '10', cells: [{ columnId: 2, value: '3' }] }]);
	});

	it('keeps numbers as numbers in other columns', async () => {
		const spy = mockApi({ respond: sheetApi });
		await addRowToSheet.run(
			context<typeof addRowToSheet.props>({
				propsValue: {
					sheet_id: '99',
					location_type: 'bottom',
					cells_note: undefined,
					cells: { column_1: 5, column_2: 0 },
				},
			}),
		);
		expect(spy.mock.calls[1][0].body).toEqual([
			{ toBottom: true, cells: [{ columnId: 1, value: 5 }, { columnId: 2, value: '0' }] },
		]);
	});

	it('does not load the columns when no value is a number', async () => {
		const spy = mockApi({ respond: sheetApi });
		await addRowToSheet.run(
			context<typeof addRowToSheet.props>({
				propsValue: {
					sheet_id: '99',
					location_type: 'top',
					cells_note: undefined,
					cells: { column_1: 'Call', column_2: '', column_3: null, column_9: 'true', load_error: 'x' },
				},
			}),
		);
		expect(spy).toHaveBeenCalledTimes(1);
		expect(spy.mock.calls[0][0].body).toEqual([
			{ toTop: true, cells: [{ columnId: 1, value: 'Call' }, { columnId: 9, value: 'true', strict: false }] },
		]);
	});

	it('still writes the row when the column types cannot be loaded', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const spy = mockApi({
			respond: (request) =>
				request.url.includes('/columns') ? httpError({ status: 500 }) : { result: [{ id: 10 }] },
		});
		await updateRow.run(
			context<typeof updateRow.props>({
				propsValue: { sheet_id: '99', row_id: '10', changes_note: undefined, cells: { column_1: 5 } },
			}),
		);
		expect(spy.mock.calls[1][0].body).toEqual([{ id: '10', cells: [{ columnId: 1, value: 5 }] }]);
	});
});

describe('column fields', () => {
	const propertyContext = { ...createMockActionContext<InputPropertyMap>({ propsValue: {} }), input: {} };

	it('leaves out columns that Smartsheet does not let the API write', async () => {
		mockApi({ respond: sheetApi });
		const fields = await smartsheetCommon.cells.props({ auth, sheet_id: '99' }, propertyContext);
		expect(Object.keys(fields)).toEqual(['column_1', 'column_2', 'column_3', 'column_8']);
	});

	it('shows why the columns could not be loaded', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		mockApi({ respond: () => httpError({ status: 404, message: 'Not Found' }) });
		const fields = await smartsheetCommon.cells.props({ auth, sheet_id: '99' }, propertyContext);
		expect(Object.keys(fields)).toEqual(['load_error']);
		expect(fields['load_error']).toMatchObject({ description: 'Could not load columns: Not Found' });
	});

	it.each([
		[{ status: 401, message: 'Your Access Token is invalid.' }, 'Could not load sheets. Check your connection.'],
		[{ status: 403, message: 'Not authorized' }, 'Could not load sheets. Check your connection.'],
		[{ status: 429, message: 'Rate limit exceeded.' }, 'Could not load sheets: too many requests. Wait a minute and try again.'],
		[{ status: 503, message: 'Smartsheet is offline.' }, 'Could not load sheets: Smartsheet is offline.'],
		[{ status: 500 }, 'Could not load sheets. Try again.'],
	])('explains a failed sheet list for %o', async (failure, placeholder) => {
		mockApi({ respond: () => httpError(failure) });
		const state = await smartsheetCommon.sheet_id().options({ auth }, propertyContext);
		expect(state).toMatchObject({ disabled: true, options: [], placeholder });
	});
});

describe('attach file to row', () => {
	it.each([
		['jpg', undefined, 'image/jpeg'],
		['PDF', undefined, 'application/pdf'],
		['abc', undefined, 'application/octet-stream'],
		[undefined, undefined, 'application/octet-stream'],
		['jpg', 'image/png', 'image/png'],
	])('sends extension %s with MIME type %s as %s', async (extension, mimeType, expected) => {
		const spy = mockApi({ respond: () => ({ result: { id: 1 } }) });
		await attachFileToRow.run(
			context<typeof attachFileToRow.props>({
				propsValue: {
					sheet_id: '99',
					row_id: '10',
					attachment_type: 'FILE',
					file: new ApFile('photo', Buffer.from('data'), extension),
					url: undefined,
					attachment_name: undefined,
					attachment_sub_type: undefined,
					mime_type: mimeType,
				},
			}),
		);
		const body = spy.mock.calls[0][0].body;
		const part = body instanceof FormData ? body.get('file') : null;
		expect(part instanceof Blob ? part.type : null).toBe(expected);
	});
});

describe('find sheets', () => {
	it.each([
		[false, '2026-01-31T10:00:00.000Z'],
		[true, '1769853600000'],
	])('formats Modified Since when Numeric Dates is %s', async (numericDates, expected) => {
		const spy = mockApi({ respond: () => ({ data: [] }) });
		await findSheetByName.run(
			context<typeof findSheetByName.props>({
				propsValue: {
					...findSheetsDefaults,
					modified_since: '2026-01-31T10:00:00.000Z',
					numeric_dates: numericDates,
				},
			}),
		);
		expect(spy.mock.calls[0][0].queryParams).toMatchObject({ modifiedSince: expected });
	});
});

describe('triggers', () => {
	it('fetches the comment of an event that has no discussion ID', async () => {
		const comment = { id: 7, discussionId: 8, text: 'Hello' };
		const spy = mockApi({ respond: () => comment });
		const body = {
			scopeObjectId: 99,
			events: [{ objectType: 'comment', eventType: 'created', id: 7, userId: 1, timestamp: '2026-01-31T10:00:00Z' }],
		};
		const rawBody = JSON.stringify(body);
		const signature = crypto.createHmac('sha256', 'shared-secret').update(rawBody).digest('hex');
		const triggerContext = {
			...createMockActionContext<InputPropertyMap>({ propsValue: { sheet_id: '99' } }),
			auth,
			payload: { body, rawBody, headers: { 'smartsheet-hmac-sha256': signature }, queryParams: {} },
			store: { get: async () => ({ webhookId: '1', sharedSecret: 'shared-secret', webhookName: 'AP' }) },
		};

		const events = await Reflect.apply(newCommentTrigger.run, newCommentTrigger, [triggerContext]);

		expect(spy.mock.calls[0][0].url).toBe(`${BASE}/sheets/99/comments/7`);
		expect(events).toEqual([{ ...body.events[0], sheetId: '99', commentData: comment }]);
	});

	it('only shows event fields that Smartsheet sends', () => {
		const eventFields = ['sheetId', 'eventType', 'objectType', 'id', 'timestamp', 'userId'];
		expect(Object.keys(Object(newCommentTrigger.sampleData))).toEqual([...eventFields, 'commentData']);
		expect(Object.keys(Object(newAttachmentTrigger.sampleData))).toEqual([...eventFields, 'attachmentData']);
		expect(Object.keys(Object(updatedRowTrigger.sampleData))).toEqual([...eventFields, 'rowData']);
	});
});
