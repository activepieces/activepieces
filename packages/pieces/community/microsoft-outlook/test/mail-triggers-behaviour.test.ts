import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newEmailTrigger } from '../src/lib/triggers/new-email';
import { newEmailInFolderTrigger } from '../src/lib/triggers/new-email-in-folder';
import { newAttachmentTrigger } from '../src/lib/triggers/new-attachment';
import { FakeGraph, fakeAuth, fakeFiles, installFakeGraph, memoryStore } from './fake-graph-mailbox';

type Hooks = {
	onEnable: (ctx: never) => Promise<unknown>;
	onDisable: (ctx: never) => Promise<unknown>;
	run: (ctx: never) => Promise<unknown[]>;
	test: (ctx: never) => Promise<unknown[]>;
};

const cases: {
	name: string;
	trigger: Hooks;
	propsValue: Record<string, unknown>;
	folder: string;
	cap: number;
	ids: (out: unknown[]) => string[];
}[] = [
	{
		name: 'New Email',
		trigger: newEmailTrigger as never,
		propsValue: {},
		folder: 'inbox',
		cap: 100,
		ids: (out) => (out as { id: string }[]).map((item) => item.id),
	},
	{
		name: 'New Email in Folder',
		trigger: newEmailInFolderTrigger as never,
		propsValue: { folderId: 'F1' },
		folder: 'F1',
		cap: 100,
		ids: (out) => (out as { id: string }[]).map((item) => item.id),
	},
	{
		name: 'New Attachment',
		trigger: newAttachmentTrigger as never,
		propsValue: { folderId: 'F1' },
		folder: 'F1',
		cap: 25,
		ids: (out) => (out as { messageId: string }[]).map((item) => item.messageId),
	},
];

let graph: FakeGraph;
let clock = Date.parse('2026-11-01T10:00:00.000Z');

function tick(seconds = 60): string {
	clock += seconds * 1000;
	return new Date(clock).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

beforeEach(() => {
	clock = Date.parse('2026-11-01T10:00:00.000Z');
	vi.spyOn(Date, 'now').mockImplementation(() => clock);
	graph = installFakeGraph();
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe.each(cases)('$name behaviour', ({ trigger, propsValue, folder, cap, ids }) => {
	function add({ id, at }: { id: string; at?: string }) {
		graph.mails.push({
			id,
			at: at ?? tick(),
			folder,
			attachments: [{ id: `att-${id}`, name: `${id}.pdf` }],
		});
	}

	function ctx({ store, isRepublish }: { store: ReturnType<typeof memoryStore>; isRepublish?: boolean }) {
		return { auth: fakeAuth, propsValue, store, files: fakeFiles, isRepublish } as never;
	}

	async function poll(store: ReturnType<typeof memoryStore>): Promise<string[]> {
		return ids(await trigger.run(ctx({ store })));
	}

	it('fires once per new email and never for mail that existed at enable', async () => {
		add({ id: 'old-1' });
		add({ id: 'old-2' });
		const store = memoryStore();
		tick();
		await trigger.onEnable(ctx({ store }));
		expect(await poll(store)).toEqual([]);
		add({ id: 'new-1' });
		expect(await poll(store)).toEqual(['new-1']);
		expect(await poll(store)).toEqual([]);
	});

	it('fires for both emails that share the same second', async () => {
		const store = memoryStore();
		await trigger.onEnable(ctx({ store }));
		const sameSecond = tick();
		add({ id: 'tie-a', at: sameSecond });
		expect(await poll(store)).toEqual(['tie-a']);
		add({ id: 'tie-b', at: sameSecond });
		expect(await poll(store)).toEqual(['tie-b']);
		expect(await poll(store)).toEqual([]);
	});

	it('drains a backlog larger than one check over several checks, oldest first, each once', async () => {
		const store = memoryStore();
		await trigger.onEnable(ctx({ store }));
		const backlog = Array.from({ length: cap * 2 + 7 }, (_, index) => `b-${index}`);
		backlog.forEach((id) => add({ id }));
		const fired: string[] = [];
		for (let check = 0; check < 4; check += 1) {
			const batch = await poll(store);
			expect(batch.length).toBeLessThanOrEqual(cap);
			fired.push(...batch);
		}
		expect(fired).toEqual(backlog);
	});

	it('loses nothing and repeats nothing across a republish', async () => {
		const store = memoryStore();
		await trigger.onEnable(ctx({ store }));
		add({ id: 'a' });
		expect(await poll(store)).toEqual(['a']);
		add({ id: 'between' });
		await trigger.onDisable(ctx({ store, isRepublish: true }));
		await trigger.onEnable(ctx({ store, isRepublish: true }));
		expect(await poll(store)).toEqual(['between']);
		expect(await poll(store)).toEqual([]);
	});

	it('continues from the cursor saved by the previous version without re-firing or losing mail', async () => {
		const emittedAt = tick();
		add({ id: 'already-emitted', at: emittedAt });
		const store = memoryStore();
		await store.put('lastPoll', Date.parse(emittedAt));
		add({ id: 'after-upgrade' });
		expect(await poll(store)).toEqual(['after-upgrade']);
		expect(await poll(store)).toEqual([]);
	});

	it('does not repeat an email when new mail arrives between page reads', async () => {
		const store = memoryStore();
		await trigger.onEnable(ctx({ store }));
		Array.from({ length: 120 }, (_, index) => `p-${index}`).forEach((id) => add({ id }));
		let injected = false;
		graph.beforePage = (url) => {
			if (!injected && url.searchParams.has('$skip')) {
				injected = true;
				add({ id: 'late' });
			}
		};
		const fired: string[] = [];
		for (let check = 0; check < 8; check += 1) {
			fired.push(...(await poll(store)));
		}
		expect(injected).toBe(cap > 50);
		expect(new Set(fired).size).toBe(fired.length);
		expect(fired).toHaveLength(injected ? 121 : 120);
	});

	it('test() returns the newest email first', async () => {
		add({ id: 'older' });
		add({ id: 'newest' });
		const sample = ids(await trigger.test(ctx({ store: memoryStore() })));
		expect(sample[0]).toBe('newest');
	});
});
