import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client, GraphError } from '@microsoft/microsoft-graph-client';
import { newEmailTrigger } from '../src/lib/triggers/new-email';
import { newEmailInFolderTrigger } from '../src/lib/triggers/new-email-in-folder';
import { outlookBatchMoveMessagesAction } from '../src/lib/actions/outlook-batch-move-messages';
import { FakeGraph, fakeAuth, fakeFiles, installFakeGraph, memoryStore } from './fake-graph-mailbox';

type Store = ReturnType<typeof memoryStore>;
type Hooks = {
	onEnable: (ctx: never) => Promise<unknown>;
	onDisable: (ctx: never) => Promise<unknown>;
	run: (ctx: never) => Promise<{ id: string }[]>;
	test: (ctx: never) => Promise<{ id: string }[]>;
};

let graph: FakeGraph;
let clock = Date.parse('2026-11-01T10:00:00.000Z');

function stamp(ms: number): string {
	return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function ctx({
	store,
	propsValue,
	isRepublish,
}: {
	store: Store;
	propsValue: Record<string, unknown>;
	isRepublish?: boolean;
}) {
	return { auth: fakeAuth, propsValue, store, files: fakeFiles, isRepublish } as never;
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

describe.each([
	{ name: 'New Email', trigger: newEmailTrigger as unknown as Hooks, propsValue: {}, folder: 'inbox' },
	{
		name: 'New Email in Folder',
		trigger: newEmailInFolderTrigger as unknown as Hooks,
		propsValue: { folderId: 'F1' },
		folder: 'F1',
	},
])('QA probes: $name', ({ trigger, propsValue, folder }) => {
	async function poll(store: Store): Promise<string[]> {
		return (await trigger.run(ctx({ store, propsValue }))).map((item) => item.id);
	}

	async function enabled(): Promise<Store> {
		const store = memoryStore();
		await trigger.onEnable(ctx({ store, propsValue }));
		clock += 60_000;
		return store;
	}

	it('ties exactly at the cap: 99 earlier + 3 sharing the 100th second all fire once', async () => {
		const store = await enabled();
		for (let index = 0; index < 99; index += 1) {
			graph.mails.push({ id: `a${index}`, at: stamp(clock + index * 1000), folder });
		}
		const tieAt = stamp(clock + 200_000);
		for (const id of ['t1', 't2', 't3']) {
			graph.mails.push({ id, at: tieAt, folder });
		}
		clock += 300_000;
		const first = await poll(store);
		const second = await poll(store);
		const third = await poll(store);
		const all = [...first, ...second, ...third];
		expect(first).toHaveLength(100);
		expect(new Set(all).size).toBe(all.length);
		expect(all.sort()).toEqual(graph.mails.map((mail) => mail.id).sort());
		expect(third).toEqual([]);
	});

	it('150 emails in one second drain over two checks without loss or repeat', async () => {
		const store = await enabled();
		const at = stamp(clock);
		for (let index = 0; index < 150; index += 1) {
			graph.mails.push({ id: `s${index}`, at, folder });
		}
		clock += 60_000;
		const all = [...(await poll(store)), ...(await poll(store)), ...(await poll(store))];
		expect(all).toHaveLength(150);
		expect(new Set(all).size).toBe(150);
	});

	it('re-enable after disable starts fresh; republish keeps the cursor', async () => {
		const store = await enabled();
		graph.mails.push({ id: 'during-publish', at: stamp(clock), folder });
		clock += 60_000;
		await trigger.onDisable(ctx({ store, propsValue, isRepublish: true }));
		await trigger.onEnable(ctx({ store, propsValue, isRepublish: true }));
		expect(await poll(store)).toEqual(['during-publish']);
		graph.mails.push({ id: 'while-off', at: stamp(clock), folder });
		clock += 60_000;
		await trigger.onDisable(ctx({ store, propsValue }));
		await trigger.onEnable(ctx({ store, propsValue }));
		clock += 60_000;
		expect(await poll(store)).toEqual([]);
	});

	it('republish of a legacy lastPoll flow keeps lastPoll and does not re-fire', async () => {
		const store = memoryStore();
		const at = stamp(clock);
		graph.mails.push({ id: 'old', at, folder });
		await store.put('lastPoll', Date.parse(at));
		await trigger.onEnable(ctx({ store, propsValue, isRepublish: true }));
		clock += 60_000;
		graph.mails.push({ id: 'new', at: stamp(clock), folder });
		clock += 60_000;
		expect(await poll(store)).toEqual(['new']);
	});

	it('a far-future timestamp neither fires nor blocks later mail', async () => {
		const store = await enabled();
		graph.mails.push({ id: 'future', at: stamp(clock + 3 * 3600_000), folder });
		graph.mails.push({ id: 'now', at: stamp(clock), folder });
		clock += 60_000;
		expect(await poll(store)).toEqual(['now']);
		clock += 60_000;
		graph.mails.push({ id: 'later', at: stamp(clock), folder });
		clock += 1000;
		expect(await poll(store)).toEqual(['later']);
	});

	it('test() returns the same object shape as run()', async () => {
		const store = await enabled();
		graph.mails.push({ id: 'x', at: stamp(clock), folder });
		clock += 60_000;
		const sample = await trigger.test(ctx({ store, propsValue }));
		const fired = await trigger.run(ctx({ store, propsValue }));
		expect(Object.keys(sample[0]).sort()).toEqual(Object.keys(fired[0]).sort());
	});
});

describe('QA probes: New Email filters over a non-matching backlog', () => {
	it('a matching email behind 250 non-matching ones fires within the drain checks, once', async () => {
		const store = memoryStore();
		const propsValue = { sender: '  Boss@Acme.com ' };
		await newEmailTrigger.onEnable(ctx({ store, propsValue }) as never);
		clock += 60_000;
		for (let index = 0; index < 250; index += 1) {
			graph.mails.push({ id: `n${index}`, at: stamp(clock + index * 1000), folder: 'inbox', from: 'x@y.com' });
		}
		graph.mails.push({ id: 'boss', at: stamp(clock + 300_000), folder: 'inbox', from: 'boss@acme.com' });
		clock += 400_000;
		const fired: string[] = [];
		for (let index = 0; index < 4; index += 1) {
			const out = (await newEmailTrigger.run(ctx({ store, propsValue }) as never)) as { id: string }[];
			fired.push(...out.map((item) => item.id));
		}
		expect(fired).toEqual(['boss']);
	});
});

describe('QA probes: batch throttle retry failure', () => {
	it('a throw on the 429 retry of a later chunk marks only the throttled items failed', async () => {
		const messageIds = Array.from({ length: 25 }, (_, index) => `old-${index + 1}`);
		const moved = (requests: { id: string }[]) => ({
			responses: requests.map((request) => ({ id: request.id, status: 201, body: { id: `new-${request.id}` } })),
		});
		const post = vi
			.fn()
			.mockImplementationOnce(async ({ requests }: { requests: { id: string }[] }) => moved(requests))
			.mockImplementationOnce(async ({ requests }: { requests: { id: string }[] }) => ({
				responses: requests.map((request, index) =>
					index < 2
						? { id: request.id, status: 429, headers: { 'Retry-After': '0.001' } }
						: { id: request.id, status: 201, body: { id: `new-${request.id}` } },
				),
			}))
			.mockRejectedValueOnce(new GraphError(503, 'down'));
		vi.spyOn(Client, 'initWithMiddleware').mockReturnValue({ api: vi.fn(() => ({ post })) } as unknown as Client);
		const result = (await outlookBatchMoveMessagesAction.run({
			auth: { type: 'OAUTH2', access_token: 'token', props: {} },
			propsValue: { messageIds, destinationFolderId: 'archive' },
		} as never)) as { succeededCount: number; failedCount: number; failed: { messageId: string; status: number }[] };
		expect(post).toHaveBeenCalledTimes(3);
		expect(result.succeededCount).toBe(23);
		expect(result.failedCount).toBe(2);
		expect(result.failed.map((item) => [item.messageId, item.status])).toEqual([
			['old-21', 503],
			['old-22', 503],
		]);
	});
});
