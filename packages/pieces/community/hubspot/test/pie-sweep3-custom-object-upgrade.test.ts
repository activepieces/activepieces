import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hubspotTestKit } from './support/hubspot-test-kit';
import { newCustomObjectPropertyChangeTrigger as customObjectTriggerSource } from '../src/lib/triggers/new-custom-object-property-change';

const trigger = hubspotTestKit.pollingTrigger({ trigger: customObjectTriggerSource });

type CustomRecord = { id: string; modified: number; value: string; changedAt: number };
type SearchFilter = { propertyName: string; operator: string; value: string };
type SearchRequest = { limit?: number; after?: string; properties?: string[]; sorts?: string[]; filterGroups?: { filters?: SearchFilter[] }[] };
type ReadRequest = { properties?: string[]; propertiesWithHistory?: string[]; inputs: { id: string }[] };
type Store = ReturnType<typeof hubspotTestKit.memoryStore>;

const realNow = Date.now.bind(Date);
const OBJECT_TYPE = '2-9001';
const WATCHED = 'favourite_colour';
const SEARCH_PAGE_LIMIT = 200;
const SEARCH_RESULT_CAP = 10_000;
const HISTORY_INPUT_LIMIT = 50;

const hubspotRequire = createRequire(path.resolve(__dirname, '../package.json'));
const sdkRequire = createRequire(fs.realpathSync(hubspotRequire.resolve('@hubspot/api-client')));

const portal = {
	offset: 0,
	records: new Array<CustomRecord>(),
	requests: 0,
	unknownPaths: new Array<string>(),
};

function sdkResponse({ status, body }: { status: number; body: unknown }) {
	const text = JSON.stringify(body);
	const headers = new Map<string, string>([['content-type', 'application/json']]);
	return {
		status,
		headers: { forEach: (callback: (value: string, key: string) => void) => headers.forEach((value, key) => callback(value, key)) },
		text: async () => text,
		buffer: async () => Buffer.from(text),
	};
}

function defaultProperties({ record }: { record: CustomRecord }): Record<string, string> {
	return {
		hs_object_id: record.id,
		hs_createdate: '2020-01-01T00:00:00.000Z',
		hs_lastmodifieddate: new Date(record.modified).toISOString(),
	};
}

function project({ record, properties }: { record: CustomRecord; properties?: string[] }) {
	const requested = properties ?? [];
	return {
		id: record.id,
		properties: { ...defaultProperties({ record }), ...(requested.includes(WATCHED) ? { [WATCHED]: record.value } : {}) },
		createdAt: '2020-01-01T00:00:00.000Z',
		updatedAt: new Date(record.modified).toISOString(),
		archived: false,
	};
}

function matches({ record, filter }: { record: CustomRecord; filter: SearchFilter }): boolean {
	const value = filter.propertyName === 'hs_object_id' ? Number(record.id) : record.modified;
	const target = Number(filter.value);
	if (filter.operator === 'GT') {
		return value > target;
	}
	if (filter.operator === 'LT') {
		return value < target;
	}
	if (filter.operator === 'GTE') {
		return value >= target;
	}
	return true;
}

function search({ request }: { request: SearchRequest }) {
	const limit = Math.min(request.limit ?? 10, SEARCH_PAGE_LIMIT);
	const offset = request.after ? Number(request.after) : 0;
	if (offset + limit > SEARCH_RESULT_CAP) {
		return { status: 400, body: { status: 'error', category: 'VALIDATION_ERROR', message: 'paging past 10,000 results' } };
	}
	const filters = (request.filterGroups ?? []).flatMap((group) => group.filters ?? []);
	const rows = portal.records.filter((record) => filters.every((filter) => matches({ record, filter })));
	const sortById = request.sorts?.[0] === 'hs_object_id';
	rows.sort((a, b) => (sortById ? Number(a.id) - Number(b.id) : a.modified - b.modified || Number(a.id) - Number(b.id)));
	const page = rows.slice(offset, offset + limit);
	return {
		status: 200,
		body: {
			total: rows.length,
			results: page.map((record) => project({ record, properties: request.properties })),
			...(offset + limit < Math.min(rows.length, SEARCH_RESULT_CAP) ? { paging: { next: { after: String(offset + limit) } } } : {}),
		},
	};
}

function readWithHistory({ request }: { request: ReadRequest }) {
	if (request.inputs.length > HISTORY_INPUT_LIMIT) {
		return { status: 400, body: { status: 'error', category: 'VALIDATION_ERROR', message: 'at most 50 inputs with propertiesWithHistory' } };
	}
	const results = request.inputs.flatMap(({ id }) => {
		const record = portal.records.find((candidate) => candidate.id === id);
		if (!record) {
			return [];
		}
		const history = (request.propertiesWithHistory ?? []).includes(WATCHED)
			? { [WATCHED]: [{ value: record.value, timestamp: new Date(record.changedAt).toISOString() }, { value: 'old', timestamp: '2020-01-01T00:00:00.000Z' }] }
			: {};
		return [{ ...project({ record, properties: request.properties }), propertiesWithHistory: history }];
	});
	return { status: 200, body: { status: 'COMPLETE', results, startedAt: new Date().toISOString(), completedAt: new Date().toISOString() } };
}

async function fakeSdkFetch({ url, init }: { url: string; init: { method: string; body?: string } }) {
	portal.requests += 1;
	const parsed = new URL(url);
	const body = JSON.parse(init.body ?? '{}');
	if (init.method === 'POST' && parsed.pathname === `/crm/v3/objects/${OBJECT_TYPE}/search`) {
		return sdkResponse(search({ request: body }));
	}
	if (init.method === 'POST' && parsed.pathname === `/crm/v3/objects/${OBJECT_TYPE}/batch/read`) {
		return sdkResponse(readWithHistory({ request: body }));
	}
	portal.unknownPaths.push(`${init.method} ${parsed.pathname}`);
	return sdkResponse({ status: 404, body: { status: 'error', message: 'not found' } });
}

function change({ count, from }: { count: number; from: number }) {
	portal.offset += 60_000;
	const base = Date.now();
	for (let index = 0; index < count; index++) {
		const id = String(from + index);
		const time = base + index;
		const existing = portal.records.find((record) => record.id === id);
		if (existing) {
			existing.modified = time;
			existing.changedAt = time;
			existing.value = `v-${time}`;
		} else {
			portal.records.push({ id, modified: time, value: `v-${time}`, changedAt: time });
		}
	}
	portal.offset += count + 60_000;
}

const ctx = ({ store, isRepublish }: { store: Store; isRepublish?: boolean }) => ({
	...hubspotTestKit.pollingContext({ store, propsValue: {}, isRepublish }),
	propsValue: { customObjectType: OBJECT_TYPE, propertyName: { values: WATCHED } },
});

async function pollUntilQuiet({ store }: { store: Store }): Promise<{ fired: string[]; requestsPerPoll: number[] }> {
	const fired: string[] = [];
	const requestsPerPoll: number[] = [];
	for (let round = 0; round < 10; round++) {
		const before = portal.requests;
		const events = await trigger.run(ctx({ store }));
		requestsPerPoll.push(portal.requests - before);
		fired.push(...hubspotTestKit.ids({ events }));
		if (events.length === 0) {
			break;
		}
	}
	return { fired, requestsPerPoll };
}

async function startOnOldVersion({ store }: { store: Store }): Promise<string[]> {
	portal.records = Array.from({ length: 50 }, (_, index) => ({ id: String(10_000 + index), modified: 1, value: 'seed', changedAt: 1 }));
	await trigger.onEnable(ctx({ store }));
	change({ count: 5, from: 20_000 });
	const first = hubspotTestKit.ids({ events: await trigger.run(ctx({ store })) });
	change({ count: 5, from: 20_005 });
	const second = hubspotTestKit.ids({ events: await trigger.run(ctx({ store })) });
	change({ count: 4_001, from: 1 });
	return [...first, ...second];
}

beforeAll(() => {
	sdkRequire('node-fetch').default = (url: string, init: { method: string; body?: string }) => fakeSdkFetch({ url, init });
});

beforeEach(() => {
	portal.records = [];
	portal.requests = 0;
	portal.unknownPaths = [];
	portal.offset = 0;
	vi.spyOn(Date, 'now').mockImplementation(() => realNow() + portal.offset);
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('New Custom Object Property Change across an upgrade with 4,001 pending changes', () => {
	it('republish keeps the cursor and every pending change fires once', async () => {
		const store = hubspotTestKit.memoryStore();
		const early = await startOnOldVersion({ store });
		expect(early).toHaveLength(10);
		await trigger.onEnable(ctx({ store, isRepublish: true }));
		const { fired, requestsPerPoll } = await pollUntilQuiet({ store });
		expect(portal.unknownPaths).toEqual([]);
		expect(fired).toHaveLength(4_001);
		expect(new Set([...early, ...fired]).size).toBe(4_011);
		expect(requestsPerPoll[0]).toBe(102);
	}, 120_000);

	it('disable on the old version, then republish: every pending change fires once', async () => {
		const store = hubspotTestKit.memoryStore();
		const early = await startOnOldVersion({ store });
		await trigger.onDisable(ctx({ store }));
		await trigger.onEnable(ctx({ store, isRepublish: true }));
		const { fired } = await pollUntilQuiet({ store });
		expect(fired).toHaveLength(4_001);
		expect(new Set([...early, ...fired]).size).toBe(4_011);
	}, 120_000);

	it('a string property value, which the builder never sends for this dynamic prop, fires nothing', async () => {
		const store = hubspotTestKit.memoryStore();
		portal.records = [];
		const stringCtx = {
			...hubspotTestKit.pollingContext({ store, propsValue: {} }),
			propsValue: { customObjectType: OBJECT_TYPE, propertyName: { values: undefined } },
		};
		await trigger.onEnable(stringCtx);
		change({ count: 3, from: 1 });
		expect(await trigger.run(stringCtx)).toEqual([]);
	});
});
