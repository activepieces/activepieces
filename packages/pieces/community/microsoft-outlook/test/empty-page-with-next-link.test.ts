import { describe, expect, it } from 'vitest';
import { Client } from '@microsoft/microsoft-graph-client';
import { Message } from '@microsoft/microsoft-graph-types';
import { mailPoll } from '../src/lib/common/mail-poll';

function pagedClient({ pages, requests = [] }: { pages: Message[][]; requests?: string[] }): Client {
	const page = (index: number) => ({
		value: pages[index],
		'@odata.nextLink': index + 1 < pages.length ? `next-${index + 1}` : undefined,
	});
	const request = {
		orderby: () => request,
		top: () => request,
		select: () => request,
		get: async () => {
			requests.push('first');
			return page(0);
		},
	};
	const client = {
		api: (url: string) =>
			url.startsWith('next-')
				? {
						get: async () => {
							requests.push(url);
							return page(Number(url.slice(5)));
						},
					}
				: request,
	};
	return client as unknown as Client;
}

describe('Graph returns an empty page that still has a next page', () => {
	it('run keeps paging past the empty page', async () => {
		const result = await mailPoll.fetchNewMessages({
			client: pagedClient({ pages: [[], [{ id: 'later', receivedDateTime: '2026-11-01T10:00:01Z' }]] }),
			url: '/me/mailFolders/inbox/messages',
			timeField: 'receivedDateTime',
			cursor: { epochMilliSeconds: Date.parse('2026-11-01T10:00:00Z'), seenMessageIds: [] },
			maxMessages: 100,
		});
		expect(result.messages.map((m) => m.id)).toEqual(['later']);
	});

	it('test sample keeps paging past the empty page', async () => {
		const sample = await mailPoll.sampleMessages({
			client: pagedClient({ pages: [[], [{ id: 'match', receivedDateTime: '2026-11-01T10:00:01Z' }]] }),
			url: '/me/mailFolders/inbox/messages',
			timeField: 'receivedDateTime',
			matches: () => true,
			sampleSize: 5,
			maxMessages: 100,
		});
		expect(sample.map((m) => m.id)).toEqual(['match']);
	});

	it('stops after 20 pages when every page is empty and has a next page', async () => {
		const requests: string[] = [];
		const emptyPages: Message[][] = Array.from({ length: 30 }, () => []);
		const result = await mailPoll.fetchNewMessages({
			client: pagedClient({ pages: emptyPages, requests }),
			url: '/me/mailFolders/inbox/messages',
			timeField: 'receivedDateTime',
			cursor: { epochMilliSeconds: Date.parse('2026-11-01T10:00:00Z'), seenMessageIds: [] },
			maxMessages: 100,
		});
		const sampleRequests: string[] = [];
		await mailPoll.sampleMessages({
			client: pagedClient({ pages: emptyPages, requests: sampleRequests }),
			url: '/me/mailFolders/inbox/messages',
			timeField: 'receivedDateTime',
			matches: () => true,
			sampleSize: 5,
			maxMessages: 100,
		});
		expect(result.messages).toEqual([]);
		expect(requests).toHaveLength(20);
		expect(sampleRequests).toHaveLength(20);
	});
});
