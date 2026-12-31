import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { twentyCustomApiCall } from '../src/lib/actions/custom-api-call';
import { twentyApi } from '../src/lib/common/api';
import type { TwentyAuthValue } from '../src/lib/common/types';

const API_KEY = 'test-key';
const RECORD_ID = '3f0c2a9e-5b1d-4c7a-9e21-8d4f6b2c1a70';
const CLOUD = 'https://api.twenty.com';
const auth = connection(CLOUD);

afterEach(() => {
	vi.restoreAllMocks();
});

function connection(baseUrl: string): TwentyAuthValue {
	return { type: AppConnectionType.CUSTOM_AUTH, props: { base_url: baseUrl, api_key: ` ${API_KEY}\n` } };
}

function mockTwenty(body: unknown = { data: {} }) {
	return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({ status: 200, headers: {}, body });
}

function requestAt({ spy, index }: { spy: ReturnType<typeof mockTwenty>; index: number }): HttpRequest {
	return spy.mock.calls[index][0];
}

describe('record IDs', () => {
	const badIds = ['', '   ', '.', '..', '?', '#', '/', 'merge', 'duplicates', 'groupBy'];
	const calls = {
		updateCompany: (id: string) => twentyApi.updateCompany({ auth, companyId: id, name: 'Acme' }),
		updateCompanyWithoutChanges: (id: string) => twentyApi.updateCompany({ auth, companyId: id }),
		updatePersonEmail: (id: string) => twentyApi.updatePerson({ auth, personId: id, email: 'a@b.co' }),
		updatePersonName: (id: string) => twentyApi.updatePerson({ auth, personId: id, firstName: 'Jane' }),
		updatePersonWithoutChanges: (id: string) => twentyApi.updatePerson({ auth, personId: id }),
		getRecord: (id: string) => twentyApi.getRecord({ auth, objectNamePlural: 'people', recordId: id }),
		updateRecord: (id: string) =>
			twentyApi.updateRecord({ auth, objectNamePlural: 'people', recordId: id, record: { city: 'Paris' } }),
		deleteRecord: (id: string) => twentyApi.deleteRecord({ auth, objectNamePlural: 'people', recordId: id }),
		destroyRecord: (id: string) =>
			twentyApi.deleteRecord({ auth, objectNamePlural: 'people', recordId: id, permanent: true }),
		restoreRecord: (id: string) => twentyApi.restoreRecord({ auth, objectNamePlural: 'people', recordId: id }),
		getObject: (id: string) => twentyApi.getObject({ auth, objectId: id }),
	};

	it.each(Object.entries(calls))('%s sends nothing for an empty or invalid ID', async (_name, call) => {
		const spy = mockTwenty();
		for (const id of badIds) {
			await expect(call(id)).rejects.toThrow('nothing was sent to Twenty');
		}
		expect(spy).not.toHaveBeenCalled();
	});

	it.each(Object.entries(calls))('%s sends a real ID on every request', async (_name, call) => {
		const spy = mockTwenty();
		await call(` ${RECORD_ID}\n`);
		expect(spy).toHaveBeenCalled();
		for (const [request] of spy.mock.calls) {
			expect(new URL(request.url).pathname).toMatch(new RegExp(`/${RECORD_ID}(/restore)?$`));
		}
	});

	it('keeps the update request as it was', async () => {
		const spy = mockTwenty();
		await twentyApi.updateCompany({ auth, companyId: RECORD_ID, name: 'Acme' });
		expect(requestAt({ spy, index: 0 })).toMatchObject({
			method: HttpMethod.PATCH,
			url: `${CLOUD}/rest/companies/${RECORD_ID}`,
			body: { name: 'Acme' },
		});
	});
});

describe('find filters', () => {
	const companyFilter = async (search: { name?: string; domainName?: string }) => {
		const spy = mockTwenty({ data: { companies: [] } });
		await twentyApi.findCompanies({ auth, ...search });
		return requestAt({ spy, index: 0 }).queryParams?.['filter'];
	};

	it.each([
		['Acme, Inc.', `name[eq]:"Acme, Inc."`],
		['The "Best" Co', `name[eq]:'The "Best" Co'`],
		[`Joe's "Best"`, `name[eq]:"Joe's "Best""`],
		['A\\B', 'name[eq]:"A\\B"'],
		['Acme\n', 'name[eq]:"Acme\\n"'],
	])('sends the company name %j as Twenty reads it', async (name, expected) => {
		expect(await companyFilter({ name })).toBe(expected);
	});

	it.each(['acme.com', 'https://acme.com', 'https://www.acme.com/'])('looks up %s in every stored form', async (domainName) => {
		const filter = await companyFilter({ domainName });
		for (const form of ['acme.com', 'www.acme.com', 'https://acme.com', 'http://acme.com', 'https://www.acme.com']) {
			expect(filter).toContain(`"${form}"`);
		}
		expect(filter).toContain(`"${domainName}"`);
	});

	it('sends no filter when every field is empty', async () => {
		expect(await companyFilter({})).toBeUndefined();
	});

	it('looks up an email as typed and in lowercase', async () => {
		const spy = mockTwenty({ data: { people: [] } });
		await twentyApi.findPeople({ auth, email: 'Jane@Example.com', lastName: 'Doe' });
		expect(requestAt({ spy, index: 0 }).queryParams).toEqual({
			filter: 'emails.primaryEmail[in]:["Jane@Example.com","jane@example.com"],name.lastName[eq]:"Doe"',
		});
	});
});

describe('Custom API Call', () => {
	const call = ({ url, baseUrl = CLOUD, failsafe }: { url: string; baseUrl?: string; failsafe?: boolean }) =>
		twentyCustomApiCall.run({
			...createMockActionContext({ propsValue: { method: HttpMethod.GET, url: { url }, failsafe } }),
			auth: connection(baseUrl),
		});

	it.each([
		{ baseUrl: CLOUD, url: '/rest/people', sentTo: `${CLOUD}/rest/people` },
		{ baseUrl: 'http://api.twenty.com', url: '/rest/people', sentTo: `${CLOUD}/rest/people` },
		{ baseUrl: CLOUD, url: 'https://acme.twenty.com/rest/people', sentTo: 'https://acme.twenty.com/rest/people' },
		{ baseUrl: CLOUD, url: '//evil.example.com/x', sentTo: `${CLOUD}//evil.example.com/x` },
		{ baseUrl: 'https://crm.acme.com/', url: 'https://crm.acme.com/rest/people', sentTo: 'https://crm.acme.com/rest/people' },
		{ baseUrl: 'http://crm.acme.com', url: 'https://crm.acme.com/rest/people', sentTo: 'https://crm.acme.com/rest/people' },
		{ baseUrl: 'http://localhost:3000', url: '/rest/people', sentTo: 'http://localhost:3000/rest/people' },
		{ baseUrl: 'http://localhost:3000', url: 'http://localhost:3000/rest/people', sentTo: 'http://localhost:3000/rest/people' },
	])('sends the key for $url on $baseUrl', async ({ baseUrl, url, sentTo }) => {
		const spy = mockTwenty();
		await call({ url, baseUrl });
		expect(requestAt({ spy, index: 0 })).toMatchObject({ url: sentTo, headers: { Authorization: `Bearer ${API_KEY}` } });
	});

	it.each([
		{ baseUrl: CLOUD, url: 'https://files.example.com/a.png' },
		{ baseUrl: CLOUD, url: 'https://api.twenty.com.evil.example.com/x' },
		{ baseUrl: CLOUD, url: 'https://eviltwenty.com/x' },
		{ baseUrl: CLOUD, url: 'https://api.twenty.com@evil.example.com/x' },
		{ baseUrl: 'https://crm.acme.com', url: 'https://api.twenty.com/rest/people' },
		{ baseUrl: 'https://crm.acme.com', url: 'http://10.0.0.5:3000/rest/people' },
	])('calls $url without the key on $baseUrl', async ({ baseUrl, url }) => {
		const spy = mockTwenty();
		await call({ url, baseUrl });
		expect(requestAt({ spy, index: 0 }).url).toBe(url);
		expect(JSON.stringify(requestAt({ spy, index: 0 }))).not.toContain(API_KEY);
	});

	it.each([
		{ baseUrl: CLOUD, url: 'http://api.twenty.com/rest/people' },
		{ baseUrl: 'https://crm.acme.com', url: 'http://crm.acme.com/rest/people' },
	])('refuses $url on $baseUrl and follows Return Error as Output', async ({ baseUrl, url }) => {
		const spy = mockTwenty();
		await expect(call({ url, baseUrl })).rejects.toThrow('not sent over http');
		await expect(call({ url, baseUrl, failsafe: true })).resolves.toMatchObject({
			response: { status: 0, body: expect.stringContaining('not sent over http') },
			request: {},
		});
		expect(spy).not.toHaveBeenCalled();
	});
});
