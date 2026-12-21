import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hubspotTestKit } from './support/hubspot-test-kit';
import { hubspotPolling } from '../src/lib/common/polling';

type TestRecord = { id: string; properties: Record<string, string | null>; propertiesWithHistory?: Record<string, { timestamp: string }[]> };

const wait = ({ ms }: { ms: number }) => new Promise<void>((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe('mapInBatches when one batch read fails', () => {
	it('starts no batch after the failure, lets in-flight reads settle, then rejects', async () => {
		const started: number[] = [];
		const settled: number[] = [];
		const items = Array.from({ length: 12 }, (_, index) => index);
		const outcome = hubspotPolling.mapInBatches({
			items,
			batchSize: 1,
			concurrency: 4,
			read: async ([index]) => {
				started.push(index);
				if (index === 1) {
					await wait({ ms: 5 });
					settled.push(index);
					throw new Error('batch 1 failed');
				}
				await wait({ ms: 30 });
				settled.push(index);
				return index;
			},
		});
		await expect(outcome).rejects.toThrow('batch 1 failed');
		expect(started).toEqual([0, 1, 2, 3]);
		expect([...settled].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
		await wait({ ms: 60 });
		expect(started).toEqual([0, 1, 2, 3]);
	});
});

describe('pollPropertyChanges when a history read fails', () => {
	it('rejects the poll and leaves the stored cursor unchanged', async () => {
		const lastPoll = Date.parse('2026-11-01T10:00:00.000Z');
		const store = hubspotTestKit.memoryStore({ initial: { lastPoll } });
		const records: TestRecord[] = Array.from({ length: 400 }, (_, index) => ({
			id: String(index + 1),
			properties: { hs_object_id: String(index + 1), hs_lastmodifieddate: new Date(lastPoll + 1_000 + index).toISOString() },
		}));
		const readCalls: number[] = [];
		const before = new Map(store.data);
		const poll = hubspotPolling.pollPropertyChanges<TestRecord>({
			search: async () => ({ results: records }),
			readWithHistory: async (request) => {
				readCalls.push(readCalls.length);
				if (readCalls.length === 2) {
					throw new Error('history read failed');
				}
				await wait({ ms: 10 });
				return {
					results: request.inputs.map(({ id }) => ({
						id,
						properties: { hs_object_id: id },
						propertiesWithHistory: { watched: [{ timestamp: new Date(lastPoll + 1_000).toISOString() }] },
					})),
				};
			},
			store,
			timestampProperty: 'hs_lastmodifieddate',
			watchedProperty: 'watched',
			properties: ['watched'],
			lastFetchEpochMS: lastPoll,
		});
		await expect(poll).rejects.toThrow('history read failed');
		expect(readCalls.length).toBe(4);
		expect(new Map(store.data)).toEqual(before);
	});
});
