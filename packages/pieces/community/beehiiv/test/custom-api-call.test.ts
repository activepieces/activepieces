import { afterEach, describe, expect, test, vi } from 'vitest';
import { beehiivCustomApiCallAction } from '../src/lib/actions/custom-api-call.action';
import { API_KEY, FakeReply, actionContext, stubBeehiiv } from './helpers';

afterEach(() => vi.restoreAllMocks());

function runCustom({ url, replies = [{ body: { data: [] } }] }: { url: string; replies?: FakeReply[] }) {
	const seen = stubBeehiiv({ replies });
	const context = actionContext({
		propsValue: { url: { url }, method: 'POST', headers: { authorization: 'Bearer other', 'X-Id': 'a' }, queryParams: {}, failsafe: false },
	});
	const result = Reflect.apply(beehiivCustomApiCallAction.run, undefined, [context]);
	return { seen, result };
}

describe('custom api call', () => {
	test('sends through the TLS-checking dispatcher with the connection key and no caller authorization', async () => {
		const { seen, result } = runCustom({ url: '/publications' });
		await result;
		expect(seen).toHaveLength(1);
		expect(seen[0].url).toBe('https://api.beehiiv.com/v2/publications');
		expect(seen[0].hasDispatcher).toBe(true);
		expect(seen[0].headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
		expect(seen[0].headers.get('x-id')).toBe('a');
	});

	test('does not echo the request body in a failed request error', async () => {
		const { result } = runCustom({ url: '/publications', replies: [{ status: 500, body: { errors: [] } }] });
		const error = await result.then(
			() => undefined,
			(caught: unknown) => caught,
		);
		expect(JSON.stringify(error instanceof Error ? error.message : error)).not.toContain(API_KEY);
	});

	test('accepts a full URL on api.beehiiv.com and refuses any other host or scheme', async () => {
		const accepted = runCustom({ url: 'https://api.beehiiv.com/v2/publications' });
		await accepted.result;
		expect(accepted.seen[0].url).toBe('https://api.beehiiv.com/v2/publications');
		for (const url of ['https://evil.example/v2', 'http://api.beehiiv.com/v2', '//evil.example/v2', 'https://user:pw@api.beehiiv.com/v2']) {
			const refused = runCustom({ url });
			await expect(refused.result).rejects.toThrow('The URL must be on https://api.beehiiv.com');
			expect(refused.seen).toHaveLength(0);
		}
	});

	test('has an output schema and stays human-only', () => {
		expect(beehiivCustomApiCallAction.outputSchema?.fields.map((field) => field.key)).toContain('status');
		expect(beehiivCustomApiCallAction.audience).toBe('human');
	});
});
