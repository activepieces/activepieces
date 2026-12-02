import { OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { Client } from '@microsoft/microsoft-graph-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { microsoftOutlookAuth } from '../src/lib/common/auth';
import { outlookAtomicCommon } from '../src/lib/common/atomic-common';
import { outlookCommon } from '../src/lib/common/client';
import { getGraphBaseUrl, microsoftCloudProperty, microsoftScopeProperty } from '../src/lib/common/microsoft-cloud';
import { microsoftOutlook } from '../src/index';

const MAILBOX = 'svc.flows@example.invalid';
const TOKEN = 'fake-access-token';

type CapturedRequest = { url: string; method: string; headers: Headers };

const captured: CapturedRequest[] = [];

function cloudValue(label: string): string {
	const option = microsoftCloudProperty.options.options.find((item) => item.label === label);
	if (!option) {
		throw new Error(`missing cloud option ${label}`);
	}
	return option.value;
}

function scopeValue(label: string): string {
	const option = microsoftScopeProperty.options.options.find((item) => item.label === label);
	if (!option) {
		throw new Error(`missing access mode option ${label}`);
	}
	return option.value;
}

function appOnlyAuth({ cloud, accessMode }: { cloud: string; accessMode: string }): OAuth2PropertyValue {
	return {
		access_token: TOKEN,
		props: { cloud, accessMode, tenant: '00000000-0000-0000-0000-000000000000', mailbox: MAILBOX },
		data: {},
	} as OAuth2PropertyValue;
}

beforeEach(() => {
	captured.length = 0;
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
			captured.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers) });
			return new Response(JSON.stringify({ id: 'inbox-id', displayName: 'Inbox', value: [] }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('cloud options', () => {
	it('keeps the existing stored values and adds a distinct DoD value', () => {
		expect(cloudValue('Commercial (Global)')).toBe('login.microsoftonline.com');
		expect(cloudValue('US Government (GCC High)')).toBe('login.microsoftonline.us');
		expect(cloudValue('US Government (DoD)')).toBe('login.microsoftonline.us:443');
		expect(scopeValue('App-only — Commercial (Global)')).toBe('https://graph.microsoft.com/.default');
		expect(scopeValue('App-only — US Government (GCC High)')).toBe('https://graph.microsoft.us/.default');
		expect(scopeValue('App-only — US Government (DoD)')).toBe('https://dod-graph.microsoft.us/.default');
		const cloudValues = microsoftCloudProperty.options.options.map((item) => item.value);
		expect(new Set(cloudValues).size).toBe(cloudValues.length);
	});

	it('maps each cloud to its Graph root', () => {
		expect(getGraphBaseUrl('login.microsoftonline.com')).toBe('https://graph.microsoft.com');
		expect(getGraphBaseUrl('login.microsoftonline.us')).toBe('https://graph.microsoft.us');
		expect(getGraphBaseUrl('login.microsoftonline.us:443')).toBe('https://dod-graph.microsoft.us');
		expect(getGraphBaseUrl(undefined)).toBe('https://graph.microsoft.com');
	});

	it('treats DoD as a government cloud', () => {
		const auth = appOnlyAuth({
			cloud: cloudValue('US Government (DoD)'),
			accessMode: scopeValue('App-only — US Government (DoD)'),
		});
		expect(outlookAtomicCommon.isGovernmentCloud(auth)).toBe(true);
	});
});

describe('connection check request', () => {
	const cases = [
		{
			name: 'DoD',
			cloud: 'US Government (DoD)',
			accessMode: 'App-only — US Government (DoD)',
			expectedUrl: `https://dod-graph.microsoft.us/v1.0/users/${encodeURIComponent(MAILBOX)}/mailFolders/inbox`,
		},
		{
			name: 'GCC High',
			cloud: 'US Government (GCC High)',
			accessMode: 'App-only — US Government (GCC High)',
			expectedUrl: `https://graph.microsoft.us/v1.0/users/${encodeURIComponent(MAILBOX)}/mailFolders/inbox`,
		},
		{
			name: 'Commercial',
			cloud: 'Commercial (Global)',
			accessMode: 'App-only — Commercial (Global)',
			expectedUrl: `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MAILBOX)}/mailFolders/inbox`,
		},
	];

	for (const testCase of cases) {
		it(`${testCase.name}: validate calls the right Graph host with the bearer token`, async () => {
			const auth = appOnlyAuth({ cloud: cloudValue(testCase.cloud), accessMode: scopeValue(testCase.accessMode) });
			const validate = microsoftOutlookAuth.validate;
			if (!validate) {
				throw new Error('auth.validate missing');
			}
			const result = await validate({ auth, server: { apiUrl: '', publicUrl: '', token: '' } } as never);
			expect(result).toEqual({ valid: true });
			expect(captured).toHaveLength(1);
			expect(captured[0].method).toBe('GET');
			expect(captured[0].url).toBe(testCase.expectedUrl);
			expect(captured[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
		});
	}

	const mismatches = [
		{ cloud: 'US Government (DoD)', accessMode: 'App-only — US Government (GCC High)' },
		{ cloud: 'US Government (DoD)', accessMode: 'App-only — Commercial (Global)' },
		{ cloud: 'US Government (GCC High)', accessMode: 'App-only — US Government (DoD)' },
		{ cloud: 'Commercial (Global)', accessMode: 'App-only — US Government (DoD)' },
	];

	for (const mismatch of mismatches) {
		it(`rejects ${mismatch.cloud} with ${mismatch.accessMode} before calling Graph`, async () => {
			const auth = appOnlyAuth({ cloud: cloudValue(mismatch.cloud), accessMode: scopeValue(mismatch.accessMode) });
			const validate = microsoftOutlookAuth.validate;
			if (!validate) {
				throw new Error('auth.validate missing');
			}
			const result = await validate({ auth, server: { apiUrl: '', publicUrl: '', token: '' } } as never);
			expect(result).toEqual({ valid: false, error: expect.stringContaining('US Government (DoD)') });
			expect(captured).toHaveLength(0);
		});
	}

	it('keeps the existing GCC High with Commercial app-only combination untouched', async () => {
		const auth = appOnlyAuth({
			cloud: cloudValue('US Government (GCC High)'),
			accessMode: scopeValue('App-only — Commercial (Global)'),
		});
		const validate = microsoftOutlookAuth.validate;
		if (!validate) {
			throw new Error('auth.validate missing');
		}
		const result = await validate({ auth, server: { apiUrl: '', publicUrl: '', token: '' } } as never);
		expect(result).toEqual({ valid: true });
		expect(captured).toHaveLength(1);
	});

	it('allows DoD with the delegated access mode', async () => {
		const auth = appOnlyAuth({
			cloud: cloudValue('US Government (DoD)'),
			accessMode: scopeValue('Delegated — Commercial (Global)'),
		});
		const validate = microsoftOutlookAuth.validate;
		if (!validate) {
			throw new Error('auth.validate missing');
		}
		const result = await validate({ auth, server: { apiUrl: '', publicUrl: '', token: '' } } as never);
		expect(result).toEqual({ valid: true });
		expect(captured[0].url.startsWith('https://dod-graph.microsoft.us/')).toBe(true);
	});

	it('DoD: an absolute nextLink on dod-graph keeps the host and the bearer token', async () => {
		const auth = appOnlyAuth({
			cloud: cloudValue('US Government (DoD)'),
			accessMode: scopeValue('App-only — US Government (DoD)'),
		});
		const nextLink = `https://dod-graph.microsoft.us/v1.0/users/${encodeURIComponent(MAILBOX)}/messages?$skiptoken=abc`;
		await outlookCommon.createClient(auth).api(nextLink).get();
		expect(captured).toHaveLength(1);
		expect(captured[0].url).toBe(nextLink);
		expect(captured[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
	});

	it('control: the Graph SDK drops the bearer token for a host outside its allowlist', async () => {
		const client = Client.initWithMiddleware({
			authProvider: { getAccessToken: () => Promise.resolve(TOKEN) },
			baseUrl: 'https://graph.example.invalid',
		});
		await client.api('/users/x/mailFolders/inbox').get();
		expect(captured).toHaveLength(1);
		expect(captured[0].url).toBe('https://graph.example.invalid/v1.0/users/x/mailFolders/inbox');
		expect(captured[0].headers.get('authorization')).toBeNull();
	});
});

describe('DoD delta links', () => {
	const auth = appOnlyAuth({
		cloud: 'login.microsoftonline.us:443',
		accessMode: 'https://dod-graph.microsoft.us/.default',
	});
	const prefix = `users/${encodeURIComponent(MAILBOX)}`;

	it('accepts a delta link on dod-graph', () => {
		const link = `https://dod-graph.microsoft.us/v1.0/${prefix}/mailFolders/delta?$deltatoken=x`;
		expect(
			outlookAtomicCommon.resolveDeltaUrl({
				auth,
				deltaLink: link,
				expectedPath: `/${prefix}/mailFolders/delta`,
				operation: 'List Mail Folders Delta',
			}),
		).toBe(link);
	});

	it('rejects a GCC High delta link on a DoD connection', () => {
		expect(() =>
			outlookAtomicCommon.resolveDeltaUrl({
				auth,
				deltaLink: `https://graph.microsoft.us/v1.0/${prefix}/mailFolders/delta?$deltatoken=x`,
				expectedPath: `/${prefix}/mailFolders/delta`,
				operation: 'List Mail Folders Delta',
			}),
		).toThrow(/not the Microsoft Graph endpoint/);
	});
});

describe('custom API call on DoD', () => {
	it('defaults the URL to the DoD Graph v1.0 root and sends the bearer token there', async () => {
		const auth = appOnlyAuth({
			cloud: 'login.microsoftonline.us:443',
			accessMode: 'https://dod-graph.microsoft.us/.default',
		});
		const action = microsoftOutlook.actions()['custom_api_call'];
		expect(action).toBeDefined();
		const urlProp = (action.props as Record<string, { props: (input: unknown) => Promise<Record<string, { defaultValue?: unknown }>> }>)['url'];
		const dynamic = await urlProp.props({ auth });
		expect(dynamic['url'].defaultValue).toBe('https://dod-graph.microsoft.us/v1.0/');

		await action.run({
			auth,
			propsValue: {
				method: 'GET',
				url: { url: `users/${MAILBOX}/mailFolders/inbox` },
				headers: {},
				queryParams: {},
				body_type: 'none',
				body: {},
				failsafe: false,
				timeout: 0,
				response_is_binary: false,
				followRedirects: false,
			},
			files: { write: async () => '' },
		} as never);
		expect(captured).toHaveLength(1);
		expect(captured[0].url).toBe(`https://dod-graph.microsoft.us/v1.0/users/${MAILBOX}/mailFolders/inbox`);
		expect(captured[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
	});
});
