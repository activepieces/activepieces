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

describe('New Email after upgrade from the legacy lastPoll cursor', () => {
	it('never fires the email at exactly lastPoll, even after idle polls', async () => {
		const lastPoll = Date.parse('2026-11-01T10:00:00Z');
		graph.mails.push({ id: 'already-fired', at: new Date(lastPoll).toISOString(), folder: 'inbox' });
		const store = memoryStore();
		await store.put('lastPoll', lastPoll);
		const ctx = { auth: fakeAuth, propsValue: {}, store, files: fakeFiles } as never;

		const first = (await newEmailTrigger.run(ctx)) as { id: string }[];
		const second = (await newEmailTrigger.run(ctx)) as { id: string }[];
		const third = (await newEmailTrigger.run(ctx)) as { id: string }[];

		expect([...first, ...second, ...third].map((m) => m.id)).toEqual([]);
	});
});
