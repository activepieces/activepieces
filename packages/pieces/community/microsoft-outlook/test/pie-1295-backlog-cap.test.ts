import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEmailTrigger } from '../src/lib/triggers/new-email';
import { FakeGraph, fakeAuth, fakeFiles, installFakeGraph, memoryStore } from './fake-graph-mailbox';

let graph: FakeGraph;

beforeEach(() => {
	vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T12:00:00Z'));
	graph = installFakeGraph();
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('PIE-1295 New Email with a large backlog', () => {
	it('reads a bounded number of pages per check and saves the cursor at the last email handled', async () => {
		const base = Date.parse('2026-11-01T09:00:00Z');
		for (let index = 0; index < 1000; index += 1) {
			graph.mails.push({ id: `m-${index}`, at: new Date(base + index * 1000).toISOString(), folder: 'inbox' });
		}
		const store = memoryStore();
		await store.put('pollCursor', { epochMilliSeconds: base - 1000, seenMessageIds: [] });
		const ctx = { auth: fakeAuth, propsValue: {}, store, files: fakeFiles } as never;

		const first = (await newEmailTrigger.run(ctx)) as { id: string }[];

		expect(first.map((m) => m.id)).toEqual(Array.from({ length: 100 }, (_, i) => `m-${i}`));
		expect(graph.requests.length).toBeLessThanOrEqual(2);
		expect(await store.get('pollCursor')).toEqual({ epochMilliSeconds: base + 99_000, seenMessageIds: ['m-99'] });

		const second = (await newEmailTrigger.run(ctx)) as { id: string }[];
		expect(second[0].id).toBe('m-100');
	});
});
