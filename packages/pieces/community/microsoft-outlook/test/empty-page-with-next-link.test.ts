import { describe, expect, it } from 'vitest';
import { Client } from '@microsoft/microsoft-graph-client';
import { Message } from '@microsoft/microsoft-graph-types';
import { mailPoll } from '../src/lib/common/mail-poll';

function pagedClient(pages: Message[][]): Client {
	const page = (index: number) => ({
		value: pages[index],
		'@odata.nextLink': index + 1 < pages.length ? `next-${index + 1}` : undefined,
	});
	const request = {
		orderby: () => request,
		top: () => request,
		select: () => request,
		get: async () => page(0),
	};
	const client = {
		api: (url: string) =>
			url.startsWith('next-') ? { get: async () => page(Number(url.slice(5))) } : request,
	};
	return client as unknown as Client;
}

describe('Graph returns an empty page that still has a next page', () => {
	it('run keeps paging past the empty page', async () => {
		const result = await mailPoll.fetchNewMessages({
			client: pagedClient([[], [{ id: 'later', receivedDateTime: '2026-11-01T10:00:01Z' }]]),
			url: '/me/mailFolders/inbox/messages',
			timeField: 'receivedDateTime',
			cursor: { epochMilliSeconds: Date.parse('2026-11-01T10:00:00Z'), seenMessageIds: [] },
			maxMessages: 100,
		});
		expect(result.messages.map((m) => m.id)).toEqual(['later']);
	});

	it('test sample keeps paging past the empty page', async () => {
		const sample = await mailPoll.sampleMessages({
			client: pagedClient([[], [{ id: 'match', receivedDateTime: '2026-11-01T10:00:01Z' }]]),
			url: '/me/mailFolders/inbox/messages',
			timeField: 'receivedDateTime',
			matches: () => true,
			sampleSize: 5,
			maxMessages: 100,
		});
		expect(sample.map((m) => m.id)).toEqual(['match']);
	});
});
