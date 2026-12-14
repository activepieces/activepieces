import { describe, expect, it, vi } from 'vitest';

const { sendRequest } = vi.hoisted(() => ({ sendRequest: vi.fn() }));
vi.mock('@activepieces/pieces-common', async (orig) => {
	const real = await orig<typeof import('@activepieces/pieces-common')>();
	return { ...real, httpClient: { sendRequest } };
});

import { PropertyType } from '@activepieces/pieces-framework';
import { hubspotAuth } from '../src/lib/auth';

const server = {
	apiUrl: 'http://localhost:3000/api/',
	publicUrl: 'http://localhost:4200/',
	mintOidcToken: async () => 'token',
};

const privateApp = {
	validate: async ({ auth }: { auth: { access_token: string } }) => {
		const privateAppAuth = hubspotAuth[1];
		if (privateAppAuth.type !== PropertyType.CUSTOM_AUTH || !privateAppAuth.validate) {
			throw new Error('private app auth has no validate');
		}
		return privateAppAuth.validate({ auth, server });
	},
};

class StatusError extends Error {
	response: { status: number; body: unknown };
	constructor(status: number) {
		super(`status ${status}`);
		this.response = { status, body: {} };
	}
}

function httpErr(status: number) {
	return new StatusError(status);
}

describe('PIE-1121 (HubSpot half): Private App validate during vendor outage', () => {
	for (const status of [429, 503]) {
		it(`HTTP ${status} is not reported as an invalid token`, async () => {
			sendRequest.mockRejectedValueOnce(httpErr(status));
			let result: unknown;
			try {
				result = await privateApp.validate({ auth: { access_token: 'pat-good' } });
			} catch {
				result = 'threw';
			}
			expect(result).not.toEqual(expect.objectContaining({ valid: false }));
		});
	}
	it('network failure is not reported as an invalid token', async () => {
		sendRequest.mockRejectedValueOnce(new TypeError('fetch failed'));
		let result: unknown;
		try { result = await privateApp.validate({ auth: { access_token: 'pat-good' } }); } catch { result = 'threw'; }
		expect(result).not.toEqual(expect.objectContaining({ valid: false }));
	});
	for (const status of [400, 401, 403]) {
		it(`HTTP ${status} is still invalid`, async () => {
			sendRequest.mockRejectedValueOnce(httpErr(status));
			expect(await privateApp.validate({ auth: { access_token: 'pat-bad' } })).toEqual({ valid: false, error: 'Invalid Private App Access Token.' });
		});
	}
	it('HTTP 503 rejects so the connection status is left alone', async () => {
		sendRequest.mockRejectedValueOnce(httpErr(503));
		await expect(privateApp.validate({ auth: { access_token: 'pat-good' } })).rejects.toThrow('status 503');
	});
});
