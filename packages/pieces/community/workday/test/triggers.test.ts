import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpMethod, HttpRequest, HttpResponse, httpClient } from '@activepieces/pieces-common';

import { employeeTerminatedTrigger } from '../src/lib/triggers/employee-terminated';
import { newHireCreatedTrigger } from '../src/lib/triggers/new-hire-created';
import { newInboxTaskTrigger } from '../src/lib/triggers/new-inbox-task';
import { newOrUpdatedBusinessObjectTrigger } from '../src/lib/triggers/new-or-updated-business-object';
import { newOrUpdatedBusinessObjectBatchTrigger } from '../src/lib/triggers/new-or-updated-business-object-batch';
import { runWqlQueryTrigger } from '../src/lib/triggers/run-wql-query';
import { scheduledReportFetchBatchTrigger } from '../src/lib/triggers/scheduled-report-fetch-batch';
import { scheduledReportFetchWqlBatchTrigger } from '../src/lib/triggers/scheduled-report-fetch-wql-batch';

const AUTH = {
	access_token: 'tok',
	props: { apiHost: 'wd2-impl-services1.workday.com', tenant: 'mytenant' },
};

function resp(body: unknown): HttpResponse {
	return { status: 200, headers: {}, body };
}

function makeStore(initial: Record<string, unknown> = {}) {
	const data: Record<string, unknown> = { ...initial };
	return {
		get: async (key: string) => (key in data ? data[key] : undefined),
		put: async (key: string, value: unknown) => {
			data[key] = value;
			return value;
		},
		delete: async (key: string) => {
			delete data[key];
		},
	};
}

function triggerContext(propsValue: Record<string, unknown>, store: ReturnType<typeof makeStore>) {
	return { auth: AUTH, store, propsValue, files: {} } as never;
}

function changedRecords({ start, count }: { start: number; count: number }) {
	return Array.from({ length: count }, (_, index) => ({
		id: `r-${start + index}`,
		lastFunctionallyUpdated: '2025-06-01T00:00:00Z',
	}));
}

function wqlRows({ count, createdMoment }: { count: number; createdMoment: string }) {
	return Array.from({ length: count }, () => ({ createdMoment }));
}

function sentQuery({ call }: { call: number }): unknown {
	const request: unknown = sendRequest.mock.calls[call][0];
	return typeof request === 'object' && request !== null && 'queryParams' in request
		? request.queryParams
		: undefined;
}

const CUSTOM_REST_PROPS = {
	source: 'rest',
	module: 'recruiting',
	businessObject: {
		objectType: '__custom__',
		customPath: '/jobPostings',
		customService: 'recruiting/v4',
	},
	dateField: 'lastFunctionallyUpdated',
	additionalFilters: undefined,
};

let sendRequest: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	sendRequest = vi.spyOn(httpClient, 'sendRequest');
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('new_or_updated_business_object', () => {
	it('test() returns standardized records', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{
						id: 'r1',
						title: 'Engineer',
						applicationStatus: 'Open',
						lastFunctionallyUpdated: '2025-06-01T00:00:00Z',
					},
				],
			}),
		);

		const items = (await newOrUpdatedBusinessObjectTrigger.test(
			triggerContext(
				{
					module: 'recruiting',
					businessObject: {
						objectType: '__custom__',
						customPath: '/jobPostings',
						customService: 'recruiting/v4',
					},
					dateField: 'lastFunctionallyUpdated',
					additionalFilters: undefined,
				},
				makeStore(),
			),
		)) as Record<string, unknown>[];

		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			job_requisition_id: 'r1',
			application_status: 'Open',
		});
	});

	it('run() returns only records newer than the last poll', async () => {
		const lastPoll = Date.parse('2025-01-01T00:00:00Z');
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{
						id: 'new',
						title: 'New',
						lastFunctionallyUpdated: '2025-06-01T00:00:00Z',
					},
					{
						id: 'old',
						title: 'Old',
						lastFunctionallyUpdated: '2024-06-01T00:00:00Z',
					},
				],
			}),
		);

		const items = (await newOrUpdatedBusinessObjectTrigger.run(
			triggerContext(
				{
					module: 'recruiting',
					businessObject: {
						objectType: '__custom__',
						customPath: '/jobPostings',
						customService: 'recruiting/v4',
					},
					dateField: 'lastFunctionallyUpdated',
					additionalFilters: undefined,
				},
				makeStore({ lastPoll }),
			),
		)) as Record<string, unknown>[];

		expect(items).toHaveLength(1);
		expect(items[0]['job_requisition_id']).toBe('new');
	});

	it('run() reads every page of changed records', async () => {
		const lastPoll = Date.parse('2025-01-01T00:00:00Z');
		sendRequest
			.mockResolvedValueOnce(resp({ total: 101, data: changedRecords({ start: 0, count: 100 }) }))
			.mockResolvedValueOnce(resp({ total: 101, data: changedRecords({ start: 100, count: 1 }) }));

		const items = await newOrUpdatedBusinessObjectTrigger.run(
			triggerContext(CUSTOM_REST_PROPS, makeStore({ lastPoll })),
		);

		expect(items).toHaveLength(101);
		expect(sendRequest).toHaveBeenCalledTimes(2);
		expect(sentQuery({ call: 0 })).toMatchObject({ limit: '100', offset: '0' });
		expect(sentQuery({ call: 1 })).toMatchObject({ limit: '100', offset: '100' });
	});

	it('test() makes one request for at most 10 records', async () => {
		sendRequest.mockResolvedValue(
			resp({ total: 101, data: changedRecords({ start: 0, count: 10 }) }),
		);

		await newOrUpdatedBusinessObjectTrigger.test(triggerContext(CUSTOM_REST_PROPS, makeStore()));

		expect(sendRequest).toHaveBeenCalledTimes(1);
		expect(sentQuery({ call: 0 })).toMatchObject({ limit: '10' });
		expect(sentQuery({ call: 0 })).not.toHaveProperty('offset');
	});
});

describe('new or updated business object over REST', () => {
	const lastPoll = Date.parse('2025-01-01T00:00:00Z');
	const workerProps = {
		source: 'rest',
		module: 'onboarding',
		businessObject: { objectType: 'workers' },
		dateField: 'lastFunctionallyUpdated',
		additionalFilters: undefined,
	};
	const caseProps = {
		source: 'rest',
		module: 'hr_services_time_tracking',
		businessObject: { objectType: 'cases' },
		dateField: 'lastFunctionallyUpdated',
		additionalFilters: { status: 'Open' },
	};
	const undated = Array.from({ length: 100 }, (_, index) => ({ id: `w-${index}` }));

	it('run() fails after one request when no worker row has a date', async () => {
		sendRequest.mockResolvedValue(resp({ total: 500, data: undated }));

		await expect(
			newOrUpdatedBusinessObjectTrigger.run(triggerContext(workerProps, makeStore({ lastPoll }))),
		).rejects.toThrow('Workday returned no date for these Worker records');

		expect(sendRequest).toHaveBeenCalledTimes(1);
		const request = sendRequest.mock.calls[0][0] as HttpRequest;
		expect(request.method).toBe(HttpMethod.GET);
		expect(request.url).toBe(
			'https://wd2-impl-services1.workday.com/ccx/api/staffing/v6/mytenant/workers',
		);
		expect(request.queryParams).toEqual({
			updatedSince: '2025-01-01T00:00:00.000Z',
			limit: '100',
			offset: '0',
		});
	});

	it('test() fails when no worker row has a date', async () => {
		sendRequest.mockResolvedValue(resp({ total: 500, data: undated.slice(0, 10) }));

		await expect(
			newOrUpdatedBusinessObjectTrigger.test(triggerContext(workerProps, makeStore())),
		).rejects.toThrow('set Source to Workday Web Services (SOAP)');
		expect(sendRequest).toHaveBeenCalledTimes(1);
	});

	it('run() fires only for cases created after the last poll', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{ id: 'new', creationDate: '2025-06-01T00:00:00Z' },
					{ id: 'old', creationDate: '2024-06-01T00:00:00Z' },
				],
			}),
		);

		const items = await newOrUpdatedBusinessObjectTrigger.run(
			triggerContext(caseProps, makeStore({ lastPoll })),
		);

		expect(items).toEqual([expect.objectContaining({ case_id: 'new' })]);
		const request = sendRequest.mock.calls[0][0] as HttpRequest;
		expect(request.url).toBe(
			'https://wd2-impl-services1.workday.com/ccx/api/helpCase/v4/mytenant/cases',
		);
		expect(request.queryParams).toMatchObject({ status: 'Open' });
	});

	it('run() skips records without a usable date and keeps lastPoll a number', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{ id: 'undated' },
					{ id: 'garbled', lastFunctionallyUpdated: 'yesterday' },
					{ id: 'dated', lastFunctionallyUpdated: '2025-06-01T00:00:00Z' },
				],
			}),
		);
		const store = makeStore({ lastPoll });

		const items = await newOrUpdatedBusinessObjectTrigger.run(
			triggerContext(CUSTOM_REST_PROPS, store),
		);

		expect(items).toEqual([expect.objectContaining({ job_requisition_id: 'dated' })]);
		expect(await store.get('lastPoll')).toBe(Date.parse('2025-06-01T00:00:00Z'));
	});

	it.each([newOrUpdatedBusinessObjectTrigger, newOrUpdatedBusinessObjectBatchTrigger])(
		'$name reads a flattened nested date field',
		async (trigger) => {
			sendRequest.mockResolvedValue(
				resp({ data: [{ id: 'n', job: { updatedMoment: '2025-06-01T00:00:00Z' } }] }),
			);
			const store = makeStore({ lastPoll });

			const items = await trigger.run(
				triggerContext({ ...CUSTOM_REST_PROPS, dateField: 'job_updatedMoment' }, store),
			);

			expect(items).toHaveLength(1);
			expect(await store.get('lastPoll')).toBe(Date.parse('2025-06-01T00:00:00Z'));
		},
	);

	it('run() stops reading cases at the first page that reaches the last poll', async () => {
		const cases = ({ count, creationDate }: { count: number; creationDate: string }) =>
			Array.from({ length: count }, () => ({ creationDate }));
		const newer = cases({ count: 100, creationDate: '2025-06-01T00:00:00Z' });
		const mixed = [
			...cases({ count: 40, creationDate: '2025-03-01T00:00:00Z' }),
			...cases({ count: 60, creationDate: '2024-06-01T00:00:00Z' }),
		];
		sendRequest
			.mockResolvedValueOnce(resp({ total: 300, data: newer }))
			.mockResolvedValueOnce(resp({ total: 300, data: mixed }));

		const items = await newOrUpdatedBusinessObjectTrigger.run(
			triggerContext(
				{ ...caseProps, additionalFilters: { desc: 'false' } },
				makeStore({ lastPoll }),
			),
		);

		expect(items).toHaveLength(140);
		expect(sendRequest).toHaveBeenCalledTimes(2);
		expect(sentQuery({ call: 0 })).toMatchObject({
			sort: 'creationDate',
			desc: 'true',
			offset: '0',
		});
		expect(sentQuery({ call: 1 })).toMatchObject({
			sort: 'creationDate',
			desc: 'true',
			offset: '100',
		});
	});

	it('test() asks for the newest cases first', async () => {
		sendRequest.mockResolvedValue(
			resp({ data: [{ id: 'c', creationDate: '2025-06-01T00:00:00Z' }] }),
		);

		await newOrUpdatedBusinessObjectTrigger.test(triggerContext(caseProps, makeStore()));

		expect(sentQuery({ call: 0 })).toMatchObject({
			sort: 'creationDate',
			desc: 'true',
			limit: '10',
		});
	});

	it('run() reads every page of a custom object even after an old record', async () => {
		sendRequest
			.mockResolvedValueOnce(
				resp({
					total: 101,
					data: [
						{ id: 'old', lastFunctionallyUpdated: '2024-06-01T00:00:00Z' },
						...changedRecords({ start: 0, count: 99 }),
					],
				}),
			)
			.mockResolvedValueOnce(resp({ total: 101, data: changedRecords({ start: 99, count: 1 }) }));

		const items = await newOrUpdatedBusinessObjectTrigger.run(
			triggerContext(CUSTOM_REST_PROPS, makeStore({ lastPoll })),
		);

		expect(items).toHaveLength(100);
		expect(sendRequest).toHaveBeenCalledTimes(2);
		expect(sentQuery({ call: 0 })).not.toHaveProperty('sort');
	});

	it('batch run() returns only records newer than the last poll', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{ id: 'new', creationDate: '2025-06-01T00:00:00Z' },
					{ id: 'old', creationDate: '2024-06-01T00:00:00Z' },
				],
			}),
		);
		const store = makeStore({ lastPoll });

		const items = await newOrUpdatedBusinessObjectBatchTrigger.run(
			triggerContext(caseProps, store),
		);

		expect(items).toEqual([
			{ total_count: 1, records: [expect.objectContaining({ case_id: 'new' })] },
		]);
		expect(await store.get('lastPoll')).toBe(Date.parse('2025-06-01T00:00:00Z'));
	});

	it('batch run() returns nothing when no record is newer', async () => {
		sendRequest.mockResolvedValue(
			resp({ data: [{ id: 'old', creationDate: '2024-06-01T00:00:00Z' }] }),
		);
		const store = makeStore({ lastPoll });

		const items = await newOrUpdatedBusinessObjectBatchTrigger.run(
			triggerContext(caseProps, store),
		);

		expect(items).toEqual([]);
		expect(await store.get('lastPoll')).toBe(lastPoll);
	});
});

describe('new_inbox_task', () => {
	function task(id: string) {
		return { businessProcess: { id, descriptor: `Task ${id}` } };
	}

	function waiting(...ids: string[]) {
		sendRequest.mockResolvedValue(resp({ total: ids.length, data: ids.map(task) }));
	}

	function republishContext(store: ReturnType<typeof makeStore>) {
		return { auth: AUTH, store, propsValue: {}, isRepublish: true } as never;
	}

	async function enabledStore(...ids: string[]) {
		const store = makeStore();
		waiting(...ids);
		await newInboxTaskTrigger.onEnable(triggerContext({}, store));
		return store;
	}

	async function poll(store: ReturnType<typeof makeStore>) {
		return await newInboxTaskTrigger.run(triggerContext({}, store));
	}

	it('fires nothing when the newest seen task is approved', async () => {
		const store = await enabledStore('a', 'b', 'c');
		waiting('b', 'c');

		expect(await poll(store)).toEqual([]);
		expect(await store.get('seenTaskIds')).toEqual(['b', 'c']);
	});

	it('fires once for a new task among old ones', async () => {
		const store = await enabledStore('a', 'b');
		waiting('a', 'n', 'b');

		expect(await poll(store)).toEqual([task('n')]);
		expect(await poll(store)).toEqual([]);
	});

	it('fires nothing when the order changes', async () => {
		const store = await enabledStore('a', 'b', 'c');
		waiting('c', 'a', 'b');

		expect(await poll(store)).toEqual([]);
	});

	it('continues from the last item stored by an older version', async () => {
		const store = makeStore({ lastItem: JSON.stringify(task('b')) });
		waiting('n', 'b', 'c');

		expect(await poll(store)).toEqual([task('n')]);
		expect(await store.get('seenTaskIds')).toEqual(['n', 'b', 'c']);
	});

	it('keeps its state on republish', async () => {
		const store = await enabledStore('a');
		const legacy = makeStore({ lastItem: JSON.stringify(task('a')) });
		waiting('n', 'a');

		await newInboxTaskTrigger.onEnable(republishContext(store));
		await newInboxTaskTrigger.onEnable(republishContext(legacy));

		expect(await store.get('seenTaskIds')).toEqual(['a']);
		expect(await legacy.get('seenTaskIds')).toBeUndefined();
	});

	it('test() returns five tasks without touching the store', async () => {
		const store = makeStore();
		waiting('a', 'b', 'c', 'd', 'e', 'f');

		const items = await newInboxTaskTrigger.test(triggerContext({}, store));

		expect(items).toHaveLength(5);
		expect(await store.get('seenTaskIds')).toBeUndefined();
	});
});

describe('WQL trigger date fields', () => {
	it.each([runWqlQueryTrigger, scheduledReportFetchWqlBatchTrigger])(
		'$name prefills the column named in the query placeholder',
		(trigger) => {
			const { query, dateField } = trigger.props;
			expect(dateField.defaultValue).toBe('createdMoment');
			expect(query.placeholder).toContain(String(dateField.defaultValue));
		},
	);
});

describe('run_wql_query', () => {
	const propsValue = {
		query: 'SELECT worker, createdMoment FROM allWorkers',
		dateField: 'createdMoment',
	};

	it('run() finds new rows past the first page', async () => {
		const lastPoll = Date.parse('2025-01-01T00:00:00Z');
		sendRequest
			.mockResolvedValueOnce(
				resp({ total: 1001, data: wqlRows({ count: 1000, createdMoment: '2024-06-01T00:00:00Z' }) }),
			)
			.mockResolvedValueOnce(
				resp({ total: 1001, data: wqlRows({ count: 1, createdMoment: '2025-06-01T00:00:00Z' }) }),
			);

		const items = await runWqlQueryTrigger.run(
			triggerContext(propsValue, makeStore({ lastPoll })),
		);

		expect(items).toEqual([expect.objectContaining({ createdMoment: '2025-06-01T00:00:00Z' })]);
		expect(sendRequest).toHaveBeenCalledTimes(2);
		expect(sentQuery({ call: 1 })).toMatchObject({ offset: '1000' });
	});

	it('test() makes a single request', async () => {
		sendRequest.mockResolvedValue(
			resp({ total: 1001, data: wqlRows({ count: 100, createdMoment: '2025-06-01T00:00:00Z' }) }),
		);

		await runWqlQueryTrigger.test(triggerContext(propsValue, makeStore()));

		expect(sendRequest).toHaveBeenCalledTimes(1);
		expect(sentQuery({ call: 0 })).toEqual({});
	});
});

describe('new_or_updated_business_object_batch', () => {
	it('test() returns a single batch item with all records', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{
						id: 'r1',
						title: 'A',
						lastFunctionallyUpdated: '2025-06-01T00:00:00Z',
					},
					{
						id: 'r2',
						title: 'B',
						lastFunctionallyUpdated: '2025-06-02T00:00:00Z',
					},
				],
			}),
		);

		const items = (await newOrUpdatedBusinessObjectBatchTrigger.test(
			triggerContext(
				{
					module: 'recruiting',
					businessObject: {
						objectType: '__custom__',
						customPath: '/jobPostings',
						customService: 'recruiting/v4',
					},
					dateField: 'lastFunctionallyUpdated',
					additionalFilters: undefined,
				},
				makeStore(),
			),
		)) as Array<{ total_count: number; records: Record<string, unknown>[] }>;

		expect(items).toHaveLength(1);
		expect(items[0].total_count).toBe(2);
	});
});

describe('scheduled_report_fetch_batch', () => {
	it('test() returns the report rows as one batch', async () => {
		sendRequest.mockResolvedValue(
			resp({ Report_Entry: [{ employee_id: 'w-1' }, { employee_id: 'w-2' }] }),
		);

		const items = (await scheduledReportFetchBatchTrigger.test(
			triggerContext({ reportId: 'lmcneil/PT_Workers', reportParameters: undefined }, makeStore()),
		)) as Array<{ total_count: number; report_id: string }>;

		expect(items).toHaveLength(1);
		expect(items[0].total_count).toBe(2);
		expect(items[0].report_id).toBe('lmcneil/PT_Workers');
	});
});

describe('scheduled_report_fetch_wql_batch', () => {
	it('test() returns WQL rows as one batch', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{
						employee_id: 'w-1',
						lastFunctionallyUpdated: '2025-06-01T00:00:00Z',
					},
				],
			}),
		);

		const items = (await scheduledReportFetchWqlBatchTrigger.test(
			triggerContext(
				{
					query: 'SELECT employee_id FROM workers',
					dateField: 'lastFunctionallyUpdated',
				},
				makeStore(),
			),
		)) as Array<{ total_count: number }>;

		expect(items).toHaveLength(1);
		expect(items[0].total_count).toBe(1);
	});
});

describe('new_hire_created', () => {
	it('polls allWorkers by createdMoment and keeps the id/descriptor keys', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{
						worker: { id: 'w-9', descriptor: 'Pat Doe' },
						hireDate: '2027-11-30',
						createdMoment: '2026-10-14T08:00:00.000Z',
					},
				],
			}),
		);
		const events = await newHireCreatedTrigger.test(triggerContext({}, makeStore()));
		const query = (sendRequest.mock.calls[0][0] as { body: { query: string } }).body.query;
		expect(query).toContain("FROM allWorkers WHERE createdMoment > '1970-01-01T00:00:00.000Z'");
		expect(events[0]).toMatchObject({
			id: 'w-9',
			descriptor: 'Pat Doe',
			hireDate: '2027-11-30',
		});
	});
});

describe('employee_terminated', () => {
	it('polls completed terminations and maps the effective date to terminationDate', async () => {
		sendRequest.mockResolvedValue(
			resp({
				data: [
					{
						worker: { id: 'w-3', descriptor: 'Sam Roe' },
						effectiveDate: '2026-10-31',
						dateAndTimeCompleted: '2026-10-14T09:00:00.000Z',
					},
				],
			}),
		);
		const events = await employeeTerminatedTrigger.test(triggerContext({}, makeStore()));
		const query = (sendRequest.mock.calls[0][0] as { body: { query: string } }).body.query;
		expect(query).toContain('FROM terminations WHERE dateAndTimeCompleted >');
		expect(events[0]).toMatchObject({
			id: 'w-3',
			descriptor: 'Sam Roe',
			terminationDate: '2026-10-31',
		});
	});
});
