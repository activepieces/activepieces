import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hubspotTestKit } from './support/hubspot-test-kit';
import { newFormSubmissionTrigger as newFormSubmissionTriggerSource } from '../src/lib/triggers/new-form-submission';

const newFormSubmissionTrigger = hubspotTestKit.pollingTrigger({ trigger: newFormSubmissionTriggerSource });

type FormValue = { name: string; value: string };
type Submission = { conversionId: string; submittedAt: number; pageUrl: string; values: FormValue[] };
type FormField = { name: string; label: string; fieldType: string };

const portal: { submissions: Submission[]; fields: FormField[] } = { submissions: [], fields: [] };
let clock = Date.parse('2026-11-01T10:00:00.000Z');

function submit({ id, values }: { id: string; values: FormValue[] }) {
	clock += 60_000;
	portal.submissions.push({ conversionId: id, submittedAt: clock, pageUrl: 'https://example.com', values });
}

function route({ url }: { url: URL }): unknown {
	if (url.pathname.startsWith('/form-integrations/v1/submissions/forms/')) {
		const ordered = [...portal.submissions].sort((a, b) => b.submittedAt - a.submittedAt);
		const limit = Number(url.searchParams.get('limit') ?? 20);
		const offset = Number(url.searchParams.get('after') ?? 0);
		const page = ordered.slice(offset, offset + limit);
		return { results: page, ...(offset + limit < ordered.length ? { paging: { next: { after: String(offset + limit) } } } : {}) };
	}
	if (url.pathname.startsWith('/forms/v2/fields/')) {
		return portal.fields;
	}
	throw new Error(`no route ${url.pathname}`);
}

const ctx = ({ store }: { store: ReturnType<typeof hubspotTestKit.memoryStore> }) =>
	({ ...hubspotTestKit.pollingContext({ store, propsValue: {} }), propsValue: { formId: 'F1', allowMultipleFiles: false } });

const valuesOf = (event: unknown) => hubspotTestKit.toRecord({ value: hubspotTestKit.field({ value: event, key: 'values' }) });

beforeEach(() => {
	portal.submissions = [];
	portal.fields = [
		{ name: 'email', label: 'Email', fieldType: 'text' },
		{ name: 'name_text', label: 'Name', fieldType: 'text' },
		{ name: 'name_choices', label: 'Name', fieldType: 'checkbox' },
		{ name: 'city_home', label: 'City', fieldType: 'text' },
		{ name: 'city_work', label: 'City', fieldType: 'text' },
	];
	clock = Date.parse('2026-11-01T10:00:00.000Z');
	vi.spyOn(Date, 'now').mockImplementation(() => clock);
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: string | URL | Request) =>
			hubspotTestKit.jsonResponse({ body: route({ url: hubspotTestKit.requestUrl({ input }) }) }),
		),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('PIE-1127: New Form Submission with fields that share a label', () => {
	it('keeps every answer and delivers later submissions over two polls', async () => {
		const store = hubspotTestKit.memoryStore();
		await newFormSubmissionTrigger.onEnable(ctx({ store }));
		submit({
			id: 'conv-1',
			values: [
				{ name: 'email', value: 'a@example.com' },
				{ name: 'name_text', value: 'Ada' },
				{ name: 'name_choices', value: 'one' },
				{ name: 'name_choices', value: 'two' },
				{ name: 'city_home', value: 'Paris' },
				{ name: 'city_work', value: 'Lyon' },
			],
		});
		submit({ id: 'conv-2', values: [{ name: 'email', value: 'b@example.com' }] });
		const first = await newFormSubmissionTrigger.run(ctx({ store }));
		expect(first.map((event) => hubspotTestKit.textField({ value: event, key: 'conversionId' }))).toEqual(['conv-1', 'conv-2']);
		expect(valuesOf(first[0])).toEqual({
			Email: 'a@example.com',
			Name: 'Ada',
			'Name (name_choices)': ['one', 'two'],
			City: 'Paris',
			'City (city_work)': 'Lyon',
		});
		submit({ id: 'conv-3', values: [{ name: 'name_choices', value: 'three' }, { name: 'name_text', value: 'Bo' }] });
		const second = await newFormSubmissionTrigger.run(ctx({ store }));
		expect(second.map((event) => hubspotTestKit.textField({ value: event, key: 'conversionId' }))).toEqual(['conv-3']);
		expect(valuesOf(second[0])).toEqual({ Name: 'Bo', 'Name (name_choices)': ['three'] });
	});

	it('keys an unknown answer by its name and suffixes it when that name is taken', async () => {
		portal.fields = [{ name: 'email', label: 'note', fieldType: 'text' }];
		const store = hubspotTestKit.memoryStore();
		await newFormSubmissionTrigger.onEnable(ctx({ store }));
		submit({ id: 'conv-1', values: [{ name: 'email', value: 'a@example.com' }, { name: 'note', value: 'hi' }, { name: 'extra', value: 'x' }] });
		const [event] = await newFormSubmissionTrigger.run(ctx({ store }));
		expect(valuesOf(event)).toEqual({ note: 'a@example.com', 'note (unmapped)': 'hi', extra: 'x' });
	});

	it('never gives two fields the same key when a label already looks like a suffixed key', async () => {
		portal.fields = [
			{ name: 'first', label: 'X (y)', fieldType: 'text' },
			{ name: 'second', label: 'X', fieldType: 'text' },
			{ name: 'y', label: 'X', fieldType: 'text' },
		];
		const store = hubspotTestKit.memoryStore();
		await newFormSubmissionTrigger.onEnable(ctx({ store }));
		submit({ id: 'conv-1', values: [{ name: 'first', value: 'one' }, { name: 'second', value: 'two' }, { name: 'y', value: 'three' }] });
		const [event] = await newFormSubmissionTrigger.run(ctx({ store }));
		expect(valuesOf(event)).toEqual({ 'X (y)': 'one', X: 'two', 'X (y) 2': 'three' });
	});
});
