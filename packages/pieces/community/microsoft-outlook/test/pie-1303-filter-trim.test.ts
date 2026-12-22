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

describe('PIE-1303 New Email From/To filters with stray spaces', () => {
	it('matches when From and To carry leading/trailing spaces and different case', async () => {
		graph.mails.push(
			{ id: 'hit', at: '2026-11-01T11:00:00Z', folder: 'inbox', from: 'Boss@Acme.com', to: 'me@acme.com' },
			{ id: 'miss', at: '2026-11-01T11:00:01Z', folder: 'inbox', from: 'other@acme.com', to: 'me@acme.com' },
		);
		const store = memoryStore();
		await store.put('pollCursor', { epochMilliSeconds: Date.parse('2026-11-01T10:00:00Z'), seenMessageIds: [] });
		const ctx = {
			auth: fakeAuth,
			propsValue: { sender: '  boss@acme.com ', recipient: ' ME@acme.com  ' },
			store,
			files: fakeFiles,
		} as never;

		const fired = (await newEmailTrigger.run(ctx)) as { id: string }[];

		expect(fired.map((m) => m.id)).toEqual(['hit']);
	});
});
