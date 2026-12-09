import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hubspotTestKit } from './support/hubspot-test-kit';
import { newFormSubmissionTrigger as newFormSubmissionTriggerSource } from '../src/lib/triggers/new-form-submission';
import { newContactPropertyChangeTrigger as newContactPropertyChangeTriggerSource } from '../src/lib/triggers/new-contact-property-change';
import { newCompanyPropertyChangeTrigger as newCompanyPropertyChangeTriggerSource } from '../src/lib/triggers/new-company-property-change';
import { newTicketPropertyChangeTrigger as newTicketPropertyChangeTriggerSource } from '../src/lib/triggers/new-ticket-property-change';
import { newContactInListTrigger as newContactInListTriggerSource } from '../src/lib/triggers/new-contact-in-list';

const newFormSubmissionTrigger = hubspotTestKit.pollingTrigger({ trigger: newFormSubmissionTriggerSource });
const newContactPropertyChangeTrigger = hubspotTestKit.pollingTrigger({ trigger: newContactPropertyChangeTriggerSource });
const newCompanyPropertyChangeTrigger = hubspotTestKit.pollingTrigger({ trigger: newCompanyPropertyChangeTriggerSource });
const newTicketPropertyChangeTrigger = hubspotTestKit.pollingTrigger({ trigger: newTicketPropertyChangeTriggerSource });
const newContactInListTrigger = hubspotTestKit.pollingTrigger({ trigger: newContactInListTriggerSource });

type CrmType = 'contacts' | 'companies' | 'tickets';
type CrmRecord = { id: string; modified: number; value: string; changedAt: number };
type FormValue = { name: string; value: string };
type Submission = { conversionId: string; submittedAt: number; pageUrl: string; values: FormValue[] };
type Store = ReturnType<typeof hubspotTestKit.memoryStore>;

const hubspotRequire = createRequire(path.resolve(__dirname, '../package.json'));
const sdkRequire = createRequire(fs.realpathSync(hubspotRequire.resolve('@hubspot/api-client')));

const TIMEZONES = ['UTC', 'America/Los_Angeles'];
const RATE_LIMIT = 100;
const RATE_WINDOW_MS = 10_000;
const MODIFIED_PROPERTY: Record<CrmType, string> = { contacts: 'lastmodifieddate', companies: 'hs_lastmodifieddate', tickets: 'hs_lastmodifieddate' };
const WATCHED = 'watched_prop';

type CrmState = {
	records: Record<CrmType, CrmRecord[]>;
	accepted: number[];
	rateLimited: number;
	clockOffset: number;
	msPerHistoryRead: number;
	lists: { listId: string; name: string; objectTypeId: string }[];
	members: { recordId: string; joinedAt: number }[];
};

const crm: CrmState = {
	records: { contacts: [], companies: [], tickets: [] },
	accepted: [],
	rateLimited: 0,
	clockOffset: 0,
	msPerHistoryRead: 0,
	lists: [],
	members: [],
};

const forms: { submissions: Submission[]; fields: { name: string; label: string; fieldType: string }[] } = { submissions: [], fields: [] };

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

function projectRecord({ type, record }: { type: CrmType; record: CrmRecord }) {
	const modified = new Date(record.modified).toISOString();
	return {
		id: record.id,
		properties: { hs_object_id: record.id, [MODIFIED_PROPERTY[type]]: modified, [WATCHED]: record.value },
		createdAt: '2020-01-01T00:00:00.000Z',
		updatedAt: modified,
		archived: false,
	};
}

function crmSearch({ type, request }: { type: CrmType; request: { limit?: number; after?: string; filterGroups?: { filters?: { operator: string; propertyName: string; value: string }[] }[] } }) {
	const limit = Math.min(request.limit ?? 10, 200);
	const offset = request.after ? Number(request.after) : 0;
	let rows = [...crm.records[type]];
	for (const group of request.filterGroups ?? []) {
		for (const filter of group.filters ?? []) {
			if (filter.propertyName === MODIFIED_PROPERTY[type] && filter.operator === 'GT') {
				rows = rows.filter((row) => row.modified > Number(filter.value));
			}
			if (filter.propertyName === MODIFIED_PROPERTY[type] && filter.operator === 'LT') {
				rows = rows.filter((row) => row.modified < Number(filter.value));
			}
			if (filter.propertyName === 'hs_object_id' && filter.operator === 'GT') {
				rows = rows.filter((row) => Number(row.id) > Number(filter.value));
			}
		}
	}
	rows.sort((a, b) => a.modified - b.modified || Number(a.id) - Number(b.id));
	const page = rows.slice(offset, offset + limit);
	return {
		total: rows.length,
		results: page.map((record) => projectRecord({ type, record })),
		paging: offset + limit < rows.length ? { next: { after: String(offset + limit) } } : undefined,
	};
}

function crmHistoryRead({ type, request }: { type: CrmType; request: { inputs: { id: string }[] } }) {
	const now = Date.now();
	crm.accepted = crm.accepted.filter((time) => time > now - RATE_WINDOW_MS);
	if (crm.accepted.length >= RATE_LIMIT) {
		crm.rateLimited += 1;
		return { status: 429, body: { status: 'error', message: 'You have reached your ten_secondly_rolling limit.', errorType: 'RATE_LIMIT', policyName: 'TEN_SECONDLY_ROLLING' } };
	}
	crm.accepted.push(now);
	crm.clockOffset += crm.msPerHistoryRead;
	const results = request.inputs.map(({ id }) => {
		const record = crm.records[type].find((candidate) => candidate.id === id);
		if (!record) {
			throw new Error(`unknown record ${id}`);
		}
		return {
			...projectRecord({ type, record }),
			propertiesWithHistory: {
				[WATCHED]: [
					{ value: record.value, timestamp: new Date(record.changedAt).toISOString() },
					{ value: 'old', timestamp: '2020-01-01T00:00:00.000Z' },
				],
			},
		};
	});
	return { status: 200, body: { status: 'COMPLETE', results, startedAt: new Date().toISOString(), completedAt: new Date().toISOString() } };
}

function isCrmType(value: string): value is CrmType {
	return value === 'contacts' || value === 'companies' || value === 'tickets';
}

async function fakeSdkFetch({ url, init }: { url: string; init: { method: string; body?: string } }) {
	const parsed = new URL(url);
	const request = JSON.parse(init.body ?? '{}');
	const crmMatch = parsed.pathname.match(/^\/crm\/v3\/objects\/(contacts|companies|tickets)\/(search|batch\/read)$/);
	const crmType = crmMatch && isCrmType(crmMatch[1]) ? crmMatch[1] : 'contacts';
	if (crmMatch && crmMatch[2] === 'search') {
		return sdkResponse({ status: 200, body: crmSearch({ type: crmType, request }) });
	}
	if (crmMatch && crmMatch[1] === 'contacts' && !request.propertiesWithHistory?.length) {
		return sdkResponse({
			status: 200,
			body: {
				status: 'COMPLETE',
				results: request.inputs.map(({ id }: { id: string }) => ({ id, properties: { hs_object_id: id, email: `${id}@example.com` }, createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z', archived: false })),
				startedAt: '2020-01-01T00:00:00.000Z',
				completedAt: '2020-01-01T00:00:00.000Z',
			},
		});
	}
	if (crmMatch) {
		return sdkResponse(crmHistoryRead({ type: crmType, request }));
	}
	if (parsed.pathname === '/crm/v3/lists/search') {
		return sdkResponse({ status: 200, body: { offset: crm.lists.length, hasMore: false, total: crm.lists.length, lists: crm.lists.map((list) => ({ ...list, processingType: 'MANUAL', processingStatus: 'COMPLETE', listVersion: 1 })) } });
	}
	if (/^\/crm\/v3\/lists\/[^/]+\/memberships\/join-order$/.test(parsed.pathname)) {
		const ordered = [...crm.members].sort((a, b) => a.joinedAt - b.joinedAt);
		return sdkResponse({ status: 200, body: { results: ordered.map((member) => ({ recordId: member.recordId, membershipTimestamp: new Date(member.joinedAt).toISOString() })) } });
	}
	return sdkResponse({ status: 404, body: { message: `unexpected ${init.method} ${parsed.pathname}` } });
}

function formRoute({ url }: { url: URL }): unknown {
	if (url.pathname.startsWith('/form-integrations/v1/submissions/forms/')) {
		const ordered = [...forms.submissions].sort((a, b) => b.submittedAt - a.submittedAt);
		const limit = Number(url.searchParams.get('limit') ?? 20);
		const offset = Number(url.searchParams.get('after') ?? 0);
		const page = ordered.slice(offset, offset + limit);
		return { results: page, ...(offset + limit < ordered.length ? { paging: { next: { after: String(offset + limit) } } } : {}) };
	}
	if (url.pathname.startsWith('/forms/v2/fields/')) {
		return forms.fields;
	}
	throw new Error(`no route ${url.pathname}`);
}

const realNow = Date.now.bind(Date);
let formClock = Date.parse('2026-11-01T10:00:00.000Z');

function submit({ id, values }: { id: string; values: FormValue[] }) {
	formClock += 60_000;
	forms.submissions.push({ conversionId: id, submittedAt: formClock, pageUrl: 'https://example.com', values });
}

const conversions = (events: unknown[]) => events.map((event) => hubspotTestKit.textField({ value: event, key: 'conversionId' }));
const formCtx = ({ store, isRepublish }: { store: Store; isRepublish?: boolean }) =>
	({ ...hubspotTestKit.pollingContext({ store, propsValue: {}, isRepublish }), propsValue: { formId: 'F1', allowMultipleFiles: false } });

function changeRecords({ type, count, from }: { type: CrmType; count: number; from: number }) {
	const base = Date.now() + 1;
	for (let index = 0; index < count; index++) {
		const id = String(from + index);
		const time = base + index;
		const existing = crm.records[type].find((record) => record.id === id);
		if (existing) {
			existing.modified = time;
			existing.changedAt = time;
			existing.value = `v-${time}`;
		} else {
			crm.records[type].push({ id, modified: time, value: `v-${time}`, changedAt: time });
		}
	}
}

function crmTypeOf({ value }: { value: string }): CrmType {
	if (!isCrmType(value)) {
		throw new Error(`unknown type ${value}`);
	}
	return value;
}

const propertyCases = [
	{ name: 'New Contact Property Change', type: crmTypeOf({ value: 'contacts' }), trigger: newContactPropertyChangeTrigger },
	{ name: 'New Company Property Change', type: crmTypeOf({ value: 'companies' }), trigger: newCompanyPropertyChangeTrigger },
	{ name: 'New Ticket Property Change', type: crmTypeOf({ value: 'tickets' }), trigger: newTicketPropertyChangeTrigger },
];

const propertyCtx = ({ store, isRepublish }: { store: Store; isRepublish?: boolean }) =>
	({ ...hubspotTestKit.pollingContext({ store, propsValue: {}, isRepublish }), propsValue: { propertyName: WATCHED } });

const listCtx = ({ store }: { store: Store }) => ({
	...hubspotTestKit.pollingContext({ store, propsValue: {} }),
	propsValue: { listId: '11', markdown: undefined, additionalPropertiesToRetrieve: undefined },
});

const originalTz = process.env['TZ'];

beforeAll(() => {
	sdkRequire('node-fetch').default = (url: string, init: { method: string; body?: string }) => fakeSdkFetch({ url, init });
});

beforeEach(() => {
	crm.records = { contacts: [], companies: [], tickets: [] };
	crm.accepted = [];
	crm.rateLimited = 0;
	crm.clockOffset = 0;
	crm.msPerHistoryRead = 0;
	crm.lists = [];
	crm.members = [];
	forms.submissions = [];
	forms.fields = [
		{ name: 'email', label: 'Email', fieldType: 'text' },
		{ name: 'name_text', label: 'Name', fieldType: 'text' },
		{ name: 'name_choices', label: 'Name', fieldType: 'checkbox' },
	];
	formClock = Date.parse('2026-11-01T10:00:00.000Z');
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
	process.env['TZ'] = originalTz;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

for (const tz of TIMEZONES) {
	describe(`New Form Submission harness (${tz})`, () => {
		beforeEach(() => {
			process.env['TZ'] = tz;
			vi.spyOn(Date, 'now').mockImplementation(() => formClock);
			vi.stubGlobal(
				'fetch',
				vi.fn(async (input: string | URL | Request) =>
					hubspotTestKit.jsonResponse({ body: formRoute({ url: hubspotTestKit.requestUrl({ input }) }) }),
				),
			);
		});

		it('fires each submission once over three polls, including one with duplicate labels', async () => {
			submit({ id: 'before-enable', values: [{ name: 'email', value: 'old@example.com' }] });
			const store = hubspotTestKit.memoryStore();
			await newFormSubmissionTrigger.onEnable(formCtx({ store }));
			submit({ id: 'dup', values: [{ name: 'name_text', value: 'Ada' }, { name: 'name_choices', value: 'x' }] });
			const first = await newFormSubmissionTrigger.run(formCtx({ store }));
			expect(conversions(first)).toEqual(['dup']);
			expect(hubspotTestKit.field({ value: first[0], key: 'values' })).toEqual({ Name: 'Ada', 'Name (name_choices)': ['x'] });
			submit({ id: 'p2', values: [{ name: 'email', value: 'b@example.com' }] });
			expect(conversions(await newFormSubmissionTrigger.run(formCtx({ store })))).toEqual(['p2']);
			submit({ id: 'p3a', values: [{ name: 'email', value: 'c@example.com' }] });
			submit({ id: 'p3b', values: [{ name: 'email', value: 'd@example.com' }] });
			expect(conversions(await newFormSubmissionTrigger.run(formCtx({ store })))).toEqual(['p3a', 'p3b']);
			expect(await newFormSubmissionTrigger.run(formCtx({ store }))).toEqual([]);
		});

		it('does not replay or lose submissions across a republish', async () => {
			const store = hubspotTestKit.memoryStore();
			await newFormSubmissionTrigger.onEnable(formCtx({ store }));
			submit({ id: 'a', values: [{ name: 'email', value: 'a@example.com' }] });
			expect(conversions(await newFormSubmissionTrigger.run(formCtx({ store })))).toEqual(['a']);
			submit({ id: 'between', values: [{ name: 'email', value: 'b@example.com' }] });
			await newFormSubmissionTrigger.onDisable(formCtx({ store, isRepublish: true }));
			await newFormSubmissionTrigger.onEnable(formCtx({ store, isRepublish: true }));
			expect(conversions(await newFormSubmissionTrigger.run(formCtx({ store })))).toEqual(['between']);
			expect(await newFormSubmissionTrigger.run(formCtx({ store }))).toEqual([]);
		});
	});

	describe(`New Contact in List harness (${tz})`, () => {
		beforeEach(() => {
			process.env['TZ'] = tz;
		});

		it('offers only contact lists and fires a member that joined after enable', async () => {
			crm.lists = [
				{ listId: '11', name: 'Contacts', objectTypeId: '0-1' },
				{ listId: '22', name: 'Companies', objectTypeId: '0-2' },
			];
			const listProp = newContactInListTrigger.props.listId;
			if (!('options' in listProp)) {
				throw new Error('listId must be a dropdown');
			}
			const dropdown = await listProp.options({ auth: hubspotTestKit.testAuth }, hubspotTestKit.pollingContext({ store: hubspotTestKit.memoryStore(), propsValue: {} }));
			expect(dropdown.options).toEqual([{ label: 'Contacts', value: '11' }]);
			crm.members = [{ recordId: '501', joinedAt: realNow() - 60_000 }];
			const store = hubspotTestKit.memoryStore();
			const ctx = listCtx({ store });
			await newContactInListTrigger.onEnable(ctx);
			crm.members.push({ recordId: '502', joinedAt: realNow() + 1_000 });
			const events = await newContactInListTrigger.run(ctx);
			expect(hubspotTestKit.ids({ events })).toEqual(['502']);
		});
	});
}

describe('Property change triggers under a 100-per-10-second limit', () => {
	for (const testCase of propertyCases) {
		it(`${testCase.name}: 2,000 changes over two polls fire once each with no 429`, async () => {
			const store = hubspotTestKit.memoryStore();
			await testCase.trigger.onEnable(propertyCtx({ store }));
			changeRecords({ type: testCase.type, count: 1_000, from: 1 });
			const first = await testCase.trigger.run(propertyCtx({ store }));
			changeRecords({ type: testCase.type, count: 1_000, from: 1_001 });
			const second = await testCase.trigger.run(propertyCtx({ store }));
			const third = await testCase.trigger.run(propertyCtx({ store }));
			const fired = hubspotTestKit.ids({ events: [...first, ...second, ...third] });
			expect(crm.rateLimited).toBe(0);
			expect(fired).toHaveLength(2_000);
			expect(new Set(fired).size).toBe(2_000);
		}, 120_000);
	}

	it('a poll that hits the deadline keeps the cursor, and the next poll delivers the rest once', async () => {
		vi.spyOn(Date, 'now').mockImplementation(() => realNow() + crm.clockOffset);
		const store = hubspotTestKit.memoryStore();
		await newContactPropertyChangeTrigger.onEnable(propertyCtx({ store }));
		changeRecords({ type: 'contacts', count: 2_000, from: 1 });
		crm.msPerHistoryRead = 3_000;
		const first = hubspotTestKit.ids({ events: await newContactPropertyChangeTrigger.run(propertyCtx({ store })) });
		expect(first.length).toBeGreaterThan(0);
		expect(first.length).toBeLessThan(2_000);
		crm.msPerHistoryRead = 0;
		const second = hubspotTestKit.ids({ events: await newContactPropertyChangeTrigger.run(propertyCtx({ store })) });
		const fired = [...first, ...second];
		expect(crm.rateLimited).toBe(0);
		expect(fired).toHaveLength(2_000);
		expect(new Set(fired).size).toBe(2_000);
	}, 120_000);

	it('does not replay changes across a republish', async () => {
		const store = hubspotTestKit.memoryStore();
		await newCompanyPropertyChangeTrigger.onEnable(propertyCtx({ store }));
		changeRecords({ type: 'companies', count: 3, from: 1 });
		expect(hubspotTestKit.ids({ events: await newCompanyPropertyChangeTrigger.run(propertyCtx({ store })) })).toHaveLength(3);
		changeRecords({ type: 'companies', count: 2, from: 10 });
		await newCompanyPropertyChangeTrigger.onDisable(propertyCtx({ store, isRepublish: true }));
		await newCompanyPropertyChangeTrigger.onEnable(propertyCtx({ store, isRepublish: true }));
		expect(hubspotTestKit.ids({ events: await newCompanyPropertyChangeTrigger.run(propertyCtx({ store })) }).sort()).toEqual(['10', '11']);
		expect(await newCompanyPropertyChangeTrigger.run(propertyCtx({ store }))).toEqual([]);
	});

	it('gives the same events west of UTC', async () => {
		process.env['TZ'] = 'America/Los_Angeles';
		const store = hubspotTestKit.memoryStore();
		await newTicketPropertyChangeTrigger.onEnable(propertyCtx({ store }));
		changeRecords({ type: 'tickets', count: 120, from: 1 });
		const fired = hubspotTestKit.ids({ events: await newTicketPropertyChangeTrigger.run(propertyCtx({ store })) });
		expect(new Set(fired).size).toBe(120);
		expect(fired).toHaveLength(120);
	}, 60_000);
});

describe('test() returns samples newest first', () => {
	it('New Form Submission', async () => {
		vi.spyOn(Date, 'now').mockImplementation(() => formClock);
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: string | URL | Request) =>
				hubspotTestKit.jsonResponse({ body: formRoute({ url: hubspotTestKit.requestUrl({ input }) }) }),
			),
		);
		submit({ id: 'older', values: [{ name: 'email', value: 'a@example.com' }] });
		submit({ id: 'middle', values: [{ name: 'email', value: 'b@example.com' }] });
		submit({ id: 'newest', values: [{ name: 'email', value: 'c@example.com' }] });
		const sample = await newFormSubmissionTrigger.test(formCtx({ store: hubspotTestKit.memoryStore() }));
		expect(conversions(sample)).toEqual(['newest', 'middle', 'older']);
	});

	for (const testCase of propertyCases) {
		it(testCase.name, async () => {
			changeRecords({ type: testCase.type, count: 3, from: 1 });
			const sample = await testCase.trigger.test(propertyCtx({ store: hubspotTestKit.memoryStore() }));
			expect(hubspotTestKit.ids({ events: sample })).toEqual(['3', '2', '1']);
		});
	}

	it('New Contact in List', async () => {
		crm.members = [
			{ recordId: '601', joinedAt: realNow() - 30_000 },
			{ recordId: '602', joinedAt: realNow() - 20_000 },
			{ recordId: '603', joinedAt: realNow() - 10_000 },
		];
		const sample = await newContactInListTrigger.test(listCtx({ store: hubspotTestKit.memoryStore() }));
		expect(hubspotTestKit.ids({ events: sample })).toEqual(['603', '602', '601']);
	});
});
