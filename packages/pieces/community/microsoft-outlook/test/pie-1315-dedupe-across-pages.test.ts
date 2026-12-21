import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEmailInFolderTrigger } from '../src/lib/triggers/new-email-in-folder';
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

describe('PIE-1315 New Email in Folder when mail arrives between page reads', () => {
	it('emits every email exactly once even when the page window shifts', async () => {
		const base = Date.parse('2026-11-01T09:00:00Z');
		for (let index = 0; index < 80; index += 1) {
			graph.mails.push({ id: `m-${index}`, at: new Date(base + index * 1000).toISOString(), folder: 'F1' });
		}
		graph.beforePage = (url) => {
			if (url.searchParams.has('$skip')) {
				graph.mails.unshift({ id: 'm-0-dup-shift', at: new Date(base).toISOString(), folder: 'F1' });
				graph.beforePage = null;
			}
		};
		const store = memoryStore();
		await store.put('pollCursor', { epochMilliSeconds: base - 1000, seenMessageIds: [] });
		const ctx = { auth: fakeAuth, propsValue: { folderId: 'F1' }, store, files: fakeFiles } as never;

		const fired = [
			...((await newEmailInFolderTrigger.run(ctx)) as { id: string }[]),
			...((await newEmailInFolderTrigger.run(ctx)) as { id: string }[]),
		].map((m) => m.id);

		expect(new Set(fired).size).toBe(fired.length);
		expect(fired.filter((id) => id.startsWith('m-') && !id.includes('dup'))).toHaveLength(80);
	});
});
