import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock('../common/client', () => ({
	outlookCommon: {
		createClient: () => ({
			api: (url: string) => {
				apiMock(url);
				return { headers: () => ({ get: async () => ({ value: [] }) }) };
			},
		}),
		mailboxPrefix: () => '/me',
	},
}));

import { findEmailAction } from './find-email';
import { outlookSearchMessagesAction } from './outlook-search-messages';

const auth = { access_token: 'token' } as never;

function sentSearch(): string {
	const url: string = apiMock.mock.calls[0][0];
	return new URLSearchParams(url.split('?')[1]).get('$search') ?? '';
}

const cases = [
	{ query: 'Quarterly report', expected: '"Quarterly report"' },
	{ query: 'subject:"Quarterly report"', expected: '"subject:\\"Quarterly report\\""' },
	{ query: 'Bergfink\\Agenda', expected: '"Bergfink\\\\Agenda"' },
	{ query: 'Bergfink & Agenda', expected: '"Bergfink & Agenda"' },
	{ query: 'Bergfink #Agenda', expected: '"Bergfink #Agenda"' },
];

describe('outlook $search query encoding', () => {
	beforeEach(() => {
		apiMock.mockReset();
	});

	it.each(cases)('Search Messages sends $query as $expected', async ({ query, expected }) => {
		await outlookSearchMessagesAction.run({
			auth,
			propsValue: { searchQuery: query, maxResults: 25 },
		} as never);
		expect(sentSearch()).toBe(expected);
	});

	it.each(cases)('Find Email sends $query as $expected', async ({ query, expected }) => {
		await findEmailAction.run({ auth, propsValue: { searchQuery: query, top: 25 } } as never);
		expect(sentSearch()).toBe(expected);
	});
});
