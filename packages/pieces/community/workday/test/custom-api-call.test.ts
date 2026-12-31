import { MockInstance, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';

import { workdayCustomApiCall } from '../src/lib/actions/custom-api-call';

const AUTH = {
	type: AppConnectionType.OAUTH2,
	access_token: 'tok',
	props: {
		apiHost: 'wd2-impl-services1.workday.com',
		tenant: 'mytenant',
	},
};

let sendRequest: MockInstance<typeof httpClient.sendRequest>;

beforeEach(() => {
	sendRequest = vi.spyOn(httpClient, 'sendRequest');
	sendRequest.mockResolvedValue({ status: 200, headers: {}, body: { ok: true } });
});

afterEach(() => {
	vi.restoreAllMocks();
});

function run({ url, props = {} }: { url: string; props?: Record<string, unknown> }) {
	const context = {
		auth: AUTH,
		propsValue: { method: 'GET', url: { url }, ...props },
		files: { write: vi.fn() },
	};
	return Reflect.apply(workdayCustomApiCall.run, workdayCustomApiCall, [context]);
}

function sentRequest({ call = 0 }: { call?: number } = {}): HttpRequest {
	return sendRequest.mock.calls[call][0];
}

describe('workdayCustomApiCall', () => {
	it.each([
		'https://evil.example.com/collect',
		'https://wd2-impl-services1.workday.com.evil.example.com/x',
		'//evil.example.com/x',
		'http://wd2-impl-services1.workday.com/x',
		'https://user@wd2-impl-services1.workday.com/x',
	])('never sends the token to %s', async (url) => {
		await expect(run({ url })).rejects.toThrow('only sends your Workday token');
		expect(sendRequest).not.toHaveBeenCalled();
	});

	it.each(['../workers', '/workers/%2e%2e/x', '/workers/.%2E/x', '/workers\\..\\x'])(
		'refuses the dot segments in %s',
		async (url) => {
			await expect(run({ url })).rejects.toThrow('".." segments');
			expect(sendRequest).not.toHaveBeenCalled();
		},
	);

	it('resolves a relative path under the tenant and adds the bearer token', async () => {
		await run({ url: '/workers' });
		expect(sentRequest().url).toBe(
			'https://wd2-impl-services1.workday.com/ccx/api/v1/mytenant/workers',
		);
		expect(sentRequest().headers).toEqual({ Authorization: 'Bearer tok' });
		expect(sentRequest().redactBodyInErrors).toBe(true);
		expect(sentRequest().followRedirects).toBeUndefined();
	});

	it('passes JSON and raw data through unchanged', async () => {
		await run({ url: '/workers', props: { method: 'POST', body_type: 'json', body: { data: 5 } } });
		expect(sentRequest().body).toBe(5);
		await run({ url: '/workers', props: { method: 'POST', body_type: 'raw', body: { data: 'x' } } });
		expect(sentRequest({ call: 1 }).body).toBe('x');
	});

	it('sends the body of a saved step that has no body type', async () => {
		await run({ url: '/workers', props: { method: 'POST', body: { name: 'a' } } });
		expect(sentRequest().body).toEqual({ name: 'a' });
	});

	it('skips empty form text fields', async () => {
		await run({
			url: '/workers',
			props: {
				method: 'POST',
				body_type: 'form_data',
				body: {
					data: [
						{ fieldName: 'empty', fieldType: 'text', textFieldValue: '' },
						{ fieldName: 'name', fieldType: 'text', textFieldValue: 'a' },
					],
				},
			},
		});
		const { body } = sentRequest();
		expect(body instanceof FormData ? Array.from(body.keys()) : []).toEqual(['name']);
	});

	it('joins list headers and query params and keeps objects as JSON', async () => {
		await run({
			url: '/workers',
			props: {
				headers: { 'X-List': ['a', 'b'] },
				queryParams: { list: ['a', 'b'], filter: { status: 'Open' } },
			},
		});
		expect(sentRequest().headers).toEqual({ 'X-List': 'a, b', Authorization: 'Bearer tok' });
		expect(sentRequest().queryParams).toEqual({ list: 'a,b', filter: '{"status":"Open"}' });
	});

	it.each([
		['photo.jpg', 'image/jpeg'],
		['report.pdf', 'application/pdf'],
	])('sends the form file %s as %s', async (filename, contentType) => {
		await run({
			url: '/workers',
			props: {
				method: 'POST',
				body_type: 'form_data',
				body: {
					data: [
						{
							fieldName: 'upload',
							fieldType: 'file',
							fileFieldValue: { data: Buffer.from('x'), filename },
						},
					],
				},
			},
		});
		const { body } = sentRequest();
		const file = body instanceof FormData ? body.get('upload') : null;
		expect(file).toMatchObject({ name: filename, type: contentType });
	});
});
