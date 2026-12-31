import { httpClient } from '@activepieces/pieces-common';
import { afterEach, expect, it, vi } from 'vitest';
import { deletedRecordTrigger } from '../src/lib/triggers/deleted-record';
import { newRecordTrigger } from '../src/lib/triggers/new-record';

const SINCE = Date.parse('2026-01-15T12:00:00.000Z');

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ['new record', newRecordTrigger, 'createdAt'],
  ['deleted record', deletedRecordTrigger, 'deletedAt'],
])('%s asks for the records since the last check', async (_, trigger, dateField) => {
  const record = { id: 'a', [dateField]: '2026-01-15T12:01:00.000Z' };
  const request = vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
    status: 200,
    body: { data: { companies: [record] } },
  } as never);

  const items = await trigger.run({
    auth: { props: { base_url: 'https://crm.test', api_key: 'key' } },
    propsValue: {
      object: { id: 'o', namePlural: 'companies', nameSingular: 'company' },
    },
    store: { get: async () => SINCE, put: async () => undefined },
  } as never);

  expect(items).toEqual([record]);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]?.[0].queryParams).toEqual({
    filter: `${dateField}[gt]:"2026-01-15T12:00:00.000Z"`,
    order_by: `${dateField}[AscNullsLast]`,
    limit: '100',
  });
});
