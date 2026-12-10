import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hubspotTestKit } from './support/hubspot-test-kit';
import { newFormSubmissionTrigger as newFormSubmissionTriggerSource } from '../src/lib/triggers/new-form-submission';

const newFormSubmissionTrigger = hubspotTestKit.pollingTrigger({ trigger: newFormSubmissionTriggerSource });

type FormValue = { name: string; value: string };
type Submission = { conversionId: string; submittedAt: number; pageUrl: string; values: FormValue[] };

const portal: { submissions: Submission[] } = { submissions: [] };
let clock = Date.parse('2026-11-01T10:00:00.000Z');

const fields = [
	{ name: 'pick', label: 'constructor', fieldType: 'checkbox' },
	{ name: 'text_one', label: 'toString', fieldType: 'text' },
	{ name: 'text_two', label: '__proto__', fieldType: 'text' },
	{ name: 'constructor', label: 'Kind', fieldType: 'text' },
];

function submit({ id, values }: { id: string; values: FormValue[] }) {
	clock += 60_000;
	portal.submissions.push({ conversionId: id, submittedAt: clock, pageUrl: 'https://example.com', values });
}

function route({ url }: { url: URL }): unknown {
	if (url.pathname.startsWith('/form-integrations/v1/submissions/forms/')) {
		return { results: [...portal.submissions].sort((a, b) => b.submittedAt - a.submittedAt) };
	}
	if (url.pathname.startsWith('/forms/v2/fields/')) {
		return fields;
	}
	throw new Error(`no route ${url.pathname}`);
}

const ctx = ({ store }: { store: ReturnType<typeof hubspotTestKit.memoryStore> }) =>
	({ ...hubspotTestKit.pollingContext({ store, propsValue: {} }), propsValue: { formId: 'F1', allowMultipleFiles: false } });

beforeEach(() => {
	portal.submissions = [];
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

describe('PIE-1132: New Form Submission with labels that match Object.prototype keys', () => {
	it('delivers every submission with the labels as own keys', async () => {
		const store = hubspotTestKit.memoryStore();
		await newFormSubmissionTrigger.onEnable(ctx({ store }));
		submit({
			id: 'conv-a',
			values: [
				{ name: 'pick', value: 'red' },
				{ name: 'pick', value: 'blue' },
				{ name: 'text_one', value: 'plain' },
				{ name: 'text_two', value: 'proto' },
				{ name: 'constructor', value: 'person' },
			],
		});
		submit({ id: 'conv-b', values: [{ name: 'pick', value: 'green' }] });
		const events = await newFormSubmissionTrigger.run(ctx({ store }));
		expect(events.map((event) => hubspotTestKit.textField({ value: event, key: 'conversionId' }))).toEqual(['conv-a', 'conv-b']);
		const values = hubspotTestKit.field({ value: events[0], key: 'values' });
		expect(typeof values === 'object' && values !== null).toBe(true);
		const own = (key: string) => Object.getOwnPropertyDescriptor(values, key);
		expect(own('constructor')?.value).toEqual(['red', 'blue']);
		expect(own('toString')?.value).toBe('plain');
		expect(own('__proto__')?.value).toBe('proto');
		expect(own('Kind')?.value).toBe('person');
		expect(Object.getOwnPropertyDescriptor(hubspotTestKit.field({ value: events[1], key: 'values' }), 'constructor')?.value).toEqual(['green']);
	});
});
