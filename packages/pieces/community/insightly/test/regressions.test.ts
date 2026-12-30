import { AppConnectionType } from '@activepieces/core-piece-types';
import { httpClient, HttpRequest, HttpResponse } from '@activepieces/pieces-common';
import { createMockActionContext, InputPropertyMap, PropertyContext } from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { findRecords } from '../src/lib/actions/find-records';
import { updateRecord } from '../src/lib/actions/update-record';
import { insightlyClient, InsightlyError, insightlyUtils, RequestParams } from '../src/lib/common/client';
import { newRecordInternals } from '../src/lib/triggers/new-record';
import { updatedRecordInternals } from '../src/lib/triggers/updated-record';

const AUTH: { type: AppConnectionType.SECRET_TEXT; secret_text: string } = { type: AppConnectionType.SECRET_TEXT, secret_text: 'key' };

function mockApi(route: (request: HttpRequest) => unknown) {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async <T,>(request: HttpRequest): Promise<HttpResponse<T>> => {
    requests.push(request);
    return { status: 200, headers: {}, body: toBody<T>(route(request)) };
  });
  return requests;
}

function isJsonBody<T>(value: unknown): value is T {
  return value !== undefined;
}

function toBody<T>(value: unknown): T {
  const parsed: unknown = JSON.parse(JSON.stringify(value ?? null));
  if (!isJsonBody<T>(parsed)) {
    throw new Error('mock body is not JSON');
  }
  return parsed;
}

function idsOf(result: unknown): unknown[] {
  return Array.isArray(result) ? result.filter(insightlyUtils.isRecord).map((record) => record['id']) : [];
}

function propertyContext(): PropertyContext {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  return { server: base.server, project: base.project, flows: base.flows, connections: base.connections };
}

beforeEach(() => {
  insightlyUtils.clearPodCache();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('update_record checkbox fields', () => {
  async function fieldProps(objectName: string) {
    return updateRecord.props.fields.props({ objectName }, propertyContext());
  }

  test('checkbox fields become optional yes/no dropdowns', async () => {
    const fields = await fieldProps('Contacts');
    expect(fields['EMAIL_OPTED_OUT'].type).toBe('STATIC_DROPDOWN');
  });

  test('a text field set to "no" stays text, and booleans or true/false text still reach a checkbox field', async () => {
    const requests = mockApi(() => ({ CONTACT_ID: 7 }));
    const run = (fields: Record<string, unknown>) =>
      updateRecord.run({ ...createMockActionContext<typeof updateRecord.props>({ propsValue: { pod: 'na1', objectName: 'Contacts', recordId: 7, fields } }), auth: AUTH });
    await run({ FIRST_NAME: 'no', EMAIL_OPTED_OUT: true });
    await run({ EMAIL_OPTED_OUT: 'False' });
    expect(requests.map((request) => request.body)).toEqual([
      { FIRST_NAME: 'no', EMAIL_OPTED_OUT: true, CONTACT_ID: 7 },
      { EMAIL_OPTED_OUT: false, CONTACT_ID: 7 },
    ]);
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
  function run({ fieldName, fieldValue, top }: { fieldName: string; fieldValue: string; top?: number }) {
    return findRecords.run({ ...createMockActionContext<typeof findRecords.props>({ propsValue: { pod: 'na1', objectName: 'Organisations', fieldName, fieldValue, top } }), auth: AUTH });
  }

  test('drops search results that only start with the value', async () => {
    const requests = mockApi(() => [
      { ORGANISATION_ID: 1, ORGANISATION_NAME: 'Acme' },
      { ORGANISATION_ID: 2, ORGANISATION_NAME: 'Acme Labs' },
      { ORGANISATION_ID: 3, ORGANISATION_NAME: ' acme ' },
    ]);
    const result = await run({ fieldName: 'ORGANISATION_NAME', fieldValue: 'Acme' });
    expect(idsOf(result)).toEqual([1, 3]);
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
    expect(idsOf(result)).toEqual([1]);
  });

  test('Max Results limits the exact matches, not the raw search page', async () => {
    mockApi(() => [
      { ORGANISATION_ID: 1, ORGANISATION_NAME: 'Acme Labs' },
      { ORGANISATION_ID: 2, ORGANISATION_NAME: 'Acme' },
      { ORGANISATION_ID: 3, ORGANISATION_NAME: 'Acme' },
    ]);
    const result = await run({ fieldName: 'ORGANISATION_NAME', fieldValue: 'Acme', top: 1 });
    expect(idsOf(result)).toEqual([2]);
  });
});

describe('find_records scan limits and dates', () => {
  function run({ fieldName, fieldValue }: { fieldName: string; fieldValue: string }) {
    return findRecords.run({ ...createMockActionContext<typeof findRecords.props>({ propsValue: { pod: 'na1', objectName: 'Organisations', fieldName, fieldValue, top: 10 } }), auth: AUTH });
  }

  test('fails clearly when the search has more hits than it scans and too few exact matches', async () => {
    mockApi((request) => {
      const top = Number(request.queryParams?.['top'] ?? '0');
      return Array.from({ length: top }, (_, index) => ({ ORGANISATION_ID: index + 1, ORGANISATION_NAME: `Acme ${index}` }));
    });
    await expect(run({ fieldName: 'ORGANISATION_NAME', fieldValue: 'Acme' })).rejects.toThrow('Search a more specific value');
  });

  test('a date-only value matches a stored date with a time', async () => {
    mockApi(() => [
      { ORGANISATION_ID: 1, DATE_CREATED_UTC: '2024-01-15 00:00:00' },
      { ORGANISATION_ID: 2, DATE_CREATED_UTC: '2024-01-16 00:00:00' },
    ]);
    expect(idsOf(await run({ fieldName: 'DATE_CREATED_UTC', fieldValue: '2024-01-15' }))).toEqual([1]);
  });
});

describe('resolvePod error handling', () => {
  test('a network error on one pod moves on to the next', async () => {
    const requester = async (params: RequestParams) => {
      if (params.pod === 'na1') {
        throw new InsightlyError({ message: 'timeout', status: 0 });
      }
      return {};
    };
    await expect(insightlyClient.resolvePod({ apiKey: 'k2', requester })).resolves.toBe('na2');
  });

  test('a rate limit is reported as is when no pod answers', async () => {
    const requester = async (params: RequestParams) => {
      if (params.pod === 'na1') {
        throw new InsightlyError({ message: 'Too many requests', status: 429 });
      }
      throw new InsightlyError({ message: 'no', status: 401 });
    };
    await expect(insightlyClient.resolvePod({ apiKey: 'k', requester })).rejects.toMatchObject({ status: 429, message: 'Too many requests' });
  });

  test('a server error on one pod still finds the pod that owns the key', async () => {
    const requester = async (params: RequestParams) => {
      if (params.pod === 'na1') {
        throw new InsightlyError({ message: 'down', status: 503 });
      }
      if (params.pod === 'eu1') {
        return {};
      }
      throw new InsightlyError({ message: 'no', status: 401 });
    };
    await expect(insightlyClient.resolvePod({ apiKey: 'k3', requester })).resolves.toBe('eu1');
  });
});

describe('record webhooks', () => {
  for (const [name, internals] of [['new_record', newRecordInternals], ['updated_record', updatedRecordInternals]] as const) {
    test(`${name} unwraps the entity`, () => {
      expect(internals.extractRecord({ entity: { CONTACT_ID: 42, FIRST_NAME: 'Ann' } })).toEqual({ CONTACT_ID: 42, FIRST_NAME: 'Ann' });
    });

    test(`${name} ignores an empty body`, () => {
      expect(internals.extractRecord({})).toBeNull();
    });
  }
});
