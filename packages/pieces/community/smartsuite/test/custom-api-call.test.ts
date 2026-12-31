import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { smartsuiteCustomApiCall } from '../src/lib/actions/custom-api-call';

const BASE = 'https://app.smartsuite.com/api/v1';
const WEBHOOKS = 'https://webhooks.smartsuite.com/smartsuite.webhooks.engine.Webhooks/ListWebhooks';
const auth = { type: AppConnectionType.CUSTOM_AUTH, props: { apiKey: ' key-123 ', accountId: 'acct1' } };

function mockSend() {
	return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async () => ({ status: 200, headers: {}, body: {} }));
}

function call({ url, ...rest }: { url: string } & Record<string, unknown>) {
	return smartsuiteCustomApiCall.run({ ...createMockActionContext({ propsValue: { method: HttpMethod.POST, url: { url }, ...rest } }), auth });
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Custom API Call', () => {
	it.each([
		['/solutions/', `${BASE}/solutions/`],
		['solutions/', `${BASE}/solutions/`],
		[`${BASE}/solutions/`, `${BASE}/solutions/`],
		[WEBHOOKS, WEBHOOKS],
	])('sends the API key for %s', async (url, sent) => {
		const spy = mockSend();
		await call({ url });
		expect(spy.mock.calls[0][0]).toMatchObject({ url: sent, headers: { Authorization: 'Token key-123', 'ACCOUNT-ID': 'acct1' } });
	});

	it.each(['//evil.example.com/x', 'HTTPS://evil.example.com/x', ' https://evil.example.com/x'])('keeps %s on the SmartSuite host', async (url) => {
		const spy = mockSend();
		await call({ url });
		expect(new URL(spy.mock.calls[0][0].url).host).toBe('app.smartsuite.com');
	});

	it.each([
		'https://files.example.com/a.png',
		'http://files.example.com/a.png',
		'https://app.smartsuite.com.evil.example.com/x',
		'https://app.smartsuite.com@evil.example.com/x',
		'https://',
	])('calls %s without the API key', async (url) => {
		const spy = mockSend();
		await call({ url });
		expect(spy.mock.calls[0][0].url).toBe(url);
		expect(JSON.stringify(spy.mock.calls[0][0])).not.toMatch(/key-123|acct1/);
	});

	it.each(['http://app.smartsuite.com/api/v1/solutions/', 'https://app.smartsuite.com:8443/x', 'https://a:b@webhooks.smartsuite.com/x'])('refuses %s', async (url) => {
		const spy = mockSend();
		await expect(call({ url })).rejects.toThrow(/full https URL/);
		await expect(call({ url, failsafe: true })).resolves.toMatchObject({ response: { status: 0, body: expect.stringContaining('full https URL') } });
		expect(spy).not.toHaveBeenCalled();
	});

	it('passes lists, text bodies and an unset Follow Redirects on like the shared helper', async () => {
		const spy = mockSend();
		await call({ url: '/x', queryParams: { ids: [1, 2] }, headers: { 'X-List': ['a', 'b'] }, body: '{"a":1}' });
		expect(spy.mock.calls[0][0]).toMatchObject({ queryParams: { ids: [1, 2] }, headers: { 'X-List': ['a', 'b'] }, body: '{"a":1}' });
		expect(spy.mock.calls[0][0].followRedirects).toBeUndefined();
	});

	it('returns a failed request as output when asked to', async () => {
		vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(new HttpError({ a: 1 }, { status: 404, responseBody: { detail: 'Not found.' } }));
		await expect(call({ url: '/x', failsafe: true })).resolves.toEqual({ response: { status: 404, body: { detail: 'Not found.' } }, request: { body: { a: 1 } } });
	});
});
