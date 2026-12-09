import { AppConnectionType } from '@activepieces/pieces-framework';
import { describe, expect, it, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { appendRowAction } from '../src/lib/actions/append-row';
import { appendMultipleRowsAction } from '../src/lib/actions/append-multiple-rows';

const calls: { method: string; url: string; body?: unknown }[] = [];

vi.mock('@microsoft/microsoft-graph-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@microsoft/microsoft-graph-client')>();
  return {
    ...original,
    Client: {
      initWithMiddleware: () => ({
        api: (url: string) => ({
          get: async () => {
            calls.push({ method: 'GET', url });
            return { values: [['Name', 'Email']], columnIndex: 1 };
          },
          patch: async (body: unknown) => {
            calls.push({ method: 'PATCH', url, body });
            return { address: 'Sheet1!B7:C7', rowIndex: 6 };
          },
        }),
      }),
    },
  };
});

describe('appending rows', () => {
  it('Append Row writes below the last value in one request', async () => {
    calls.length = 0;
    const result = await appendRowAction.run({
      ...createMockActionContext({
        propsValue: {
          ...WORKBOOK,
          isFirstRowHeaders: true,
          values: { '0': 'Ann', '1': 'a@x.com' },
        },
      }),
      auth: AUTH,
    });

    expect(calls.filter((call) => call.method === 'PATCH')).toEqual([
      {
        method: 'PATCH',
        url: `${WORKSHEET}/usedRange(valuesOnly=true)/rowsBelow(count=1)/entireRow/intersection(anotherRange='B:C')`,
        body: { values: [['Ann', 'a@x.com']] },
      },
    ]);
    expect(calls.some((call) => call.method === 'GET' && call.url.startsWith(`${WORKSHEET}/usedRange`))).toBe(false);
    expect(result.row).toBe(7);
  });

  it('Append Multiple Rows asks for as many rows as it writes', async () => {
    calls.length = 0;
    await appendMultipleRowsAction.run({
      ...createMockActionContext({
        propsValue: {
          ...WORKBOOK,
          values: { values: [{ '0': 'Ann', '1': 'a@x.com' }, { '0': 'Bob', '1': 'b@x.com' }] },
          filterMarkdown: undefined,
          filterColumn: undefined,
          filterType: undefined,
          filterValue: {},
        },
      }),
      auth: AUTH,
    });

    expect(calls.filter((call) => call.method === 'PATCH').map((call) => call.url)).toEqual([
      `${WORKSHEET}/usedRange(valuesOnly=true)/rowsBelow(count=2)/entireRow/intersection(anotherRange='B:C')`,
    ]);
  });
});

const WORKBOOK = {
  storageSource: 'onedrive',
  siteId: undefined,
  documentId: undefined,
  workbookId: 'workbook-1',
  worksheetId: 'Sheet1',
};

const WORKSHEET = '/me/drive/items/workbook-1/workbook/worksheets/Sheet1';

const AUTH = {
  type: AppConnectionType.OAUTH2 as const,
  access_token: 'token',
  client_id: 'client',
  client_secret: 'secret',
  redirect_url: 'https://example.com/redirect',
  token_type: 'Bearer',
  claimed_at: 0,
  refresh_token: 'refresh',
  scope: 'Files.ReadWrite',
  token_url: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  data: {},
  props: {},
};
