import { AppConnectionType } from '@activepieces/core-piece-types';
import { httpClient, HttpRequest, HttpResponse } from '@activepieces/pieces-common';
import { createMockActionContext, PropertyContext } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { findRecords } from '../src/lib/actions/find-records';
import { updateRecord } from '../src/lib/actions/update-record';
import { insightlyClient, InsightlyError, insightlyUtils, RequestParams } from '../src/lib/common/client';
import { newRecord } from '../src/lib/triggers/new-record';
import { updatedRecord } from '../src/lib/triggers/updated-record';

const AUTH: { type: AppConnectionType.SECRET_TEXT; secret_text: string } = { type: AppConnectionType.SECRET_TEXT, secret_text: 'key' };

function mockApi(route: (request: HttpRequest) => unknown) {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async <T,>(request: HttpRequest): Promise<HttpResponse<T>> => {
    requests.push(request);
    return { status: 200, headers: {}, body: route(request) as T };
  });
  return requests;
}

beforeEach(() => {
  insightlyUtils.clearPodCache();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('update_record checkbox fields', () => {
  async function fieldProps(objectName: string) {
    const props = updateRecord.props.fields.props as (input: Record<string, unknown>, ctx: PropertyContext) => Promise<Record<string, { type: string }>>;
    return props({ objectName }, {} as PropertyContext);
  }

  test('checkbox fields become optional yes/no dropdowns', async () => {
    const fields = await fieldProps('Contacts');
    expect(fields['EMAIL_OPTED_OUT'].type).toBe('STATIC_DROPDOWN');
  });

  test('an untouched checkbox field is not sent, yes and no map to booleans', async () => {
    const requests = mockApi(() => ({ CONTACT_ID: 7 }));
    const run = (fields: Record<string, unknown>) =>
      updateRecord.run({ ...createMockActionContext<typeof updateRecord.props>({ propsValue: { pod: 'na1', objectName: 'Contacts', recordId: 7, fields } }), auth: AUTH });
    await run({ FIRST_NAME: 'Ann', EMAIL_OPTED_OUT: undefined });
    await run({ EMAIL_OPTED_OUT: 'no' });
    await run({ EMAIL_OPTED_OUT: 'yes' });
    expect(requests.map((request) => request.body)).toEqual([
      { FIRST_NAME: 'Ann', CONTACT_ID: 7 },
      { EMAIL_OPTED_OUT: false, CONTACT_ID: 7 },
      { EMAIL_OPTED_OUT: true, CONTACT_ID: 7 },
    ]);
  });
});

describe('find_records exact match', () => {
  function run(propsValue: Record<string, unknown>) {
    return findRecords.run({ ...createMockActionContext<typeof findRecords.props>({ propsValue: { pod: 'na1', objectName: 'Organisations', top: undefined, ...propsValue } }), auth: AUTH });
  }

  test('drops search results that only start with the value', async () => {
    const requests = mockApi(() => [
      { ORGANISATION_ID: 1, ORGANISATION_NAME: 'Acme' },
      { ORGANISATION_ID: 2, ORGANISATION_NAME: 'Acme Labs' },
      { ORGANISATION_ID: 3, ORGANISATION_NAME: ' acme ' },
    ]);
    const result = await run({ fieldName: 'ORGANISATION_NAME', fieldValue: 'Acme' });
    expect(result.map((record) => record.id)).toEqual([1, 3]);
    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toBe('https://api.na1.insightly.com/v3.1/Organisations/Search');
    expect(requests[0].queryParams).toMatchObject({ field_name: 'ORGANISATION_NAME', field_value: 'Acme' });
  });

  test('matches custom fields inside CUSTOMFIELDS', async () => {
    mockApi(() => [
      { ORGANISATION_ID: 1, CUSTOMFIELDS: [{ FIELD_NAME: 'Tier__c', FIELD_VALUE: 'Gold' }] },
      { ORGANISATION_ID: 2, CUSTOMFIELDS: [{ FIELD_NAME: 'Tier__c', FIELD_VALUE: 'Gold Plus' }] },
    ]);
    const result = await run({ fieldName: 'Tier__c', fieldValue: 'gold' });
    expect(result.map((record) => record.id)).toEqual([1]);
  });

  test('Max Results limits the exact matches, not the raw search page', async () => {
    mockApi(() => [
      { ORGANISATION_ID: 1, ORGANISATION_NAME: 'Acme Labs' },
      { ORGANISATION_ID: 2, ORGANISATION_NAME: 'Acme' },
      { ORGANISATION_ID: 3, ORGANISATION_NAME: 'Acme' },
    ]);
    const result = await run({ fieldName: 'ORGANISATION_NAME', fieldValue: 'Acme', top: 1 });
    expect(result.map((record) => record.id)).toEqual([2]);
  });
});

describe('resolvePod error handling', () => {
  test('a rate limit on a candidate pod is reported, not treated as a wrong pod', async () => {
    const tried: string[] = [];
    const requester = async (params: RequestParams) => {
      tried.push(params.pod);
      throw new InsightlyError({ message: 'Too many requests', status: 429 });
    };
    await expect(insightlyClient.resolvePod({ apiKey: 'k', requester })).rejects.toMatchObject({ status: 429, message: 'Too many requests' });
    expect(tried).toEqual(['na1']);
  });
});

describe('record webhooks', () => {
  for (const trigger of [newRecord, updatedRecord]) {
    test(`${trigger.name} unwraps the entity and adds recordId`, async () => {
      const context = { payload: { body: { entity: { CONTACT_ID: 42, FIRST_NAME: 'Ann' } } }, propsValue: { objectType: 'Contacts' } };
      const result = await trigger.run(context as unknown as Parameters<typeof trigger.run>[0]);
      expect(result).toEqual([{ CONTACT_ID: 42, FIRST_NAME: 'Ann', recordId: 42, objectType: 'Contacts' }]);
    });

    test(`${trigger.name} ignores an empty body`, async () => {
      const context = { payload: { body: {} }, propsValue: { objectType: 'Contacts' } };
      expect(await trigger.run(context as unknown as Parameters<typeof trigger.run>[0])).toEqual([]);
    });
  }
});
