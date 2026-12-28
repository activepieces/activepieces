import { AppConnectionType } from '@activepieces/pieces-framework';
import { GraphError } from '@microsoft/microsoft-graph-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { getRangeAction } from '../src/lib/actions/get-cells-in-range';

const graph = vi.hoisted(() => ({ handlers: new Map<string, () => unknown>(), requested: [] as string[] }));

vi.mock('@microsoft/microsoft-graph-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@microsoft/microsoft-graph-client')>();
  return {
    ...original,
    Client: {
      initWithMiddleware: () => ({
        api: (url: string) => ({
          get: async () => {
            graph.requested.push(url);
            const handler = graph.handlers.get(url);
            if (!handler) {
              throw new Error(`unexpected request ${url}`);
            }
            return handler();
          },
        }),
      }),
    },
  };
});

describe('Get Cells in Range', () => {
  afterEach(() => {
    graph.handlers.clear();
    graph.requested.length = 0;
  });

  it('reads a bounded range as before', async () => {
    const range = { address: 'Sheet1!A1:C5', values: [['Name', 'Age', '']] };
    graph.handlers.set(`${SHEET}/range(address='A1:C5')`, () => range);

    expect(await runWith({ range: 'a1:c5' })).toEqual(range);
    expect(graph.requested).toEqual([`${SHEET}/range(address='A1:C5')`]);
  });

  it('reads only the filled part of whole columns', async () => {
    const used = { address: 'Sheet1!A1:B2', rowCount: 2, values: [['Name', 'Age'], ['Ann', 30]] };
    graph.handlers.set(`${SHEET}/range(address='A:C')/usedRange(valuesOnly=true)`, () => used);

    expect(await runWith({ range: 'A:C' })).toEqual(used);
  });

  it('returns an empty range with the usual fields when whole rows hold no data', async () => {
    graph.handlers.set(`${SHEET}/range(address='2:5')/usedRange(valuesOnly=true)`, () => {
      throw new GraphError(404, 'The requested resource doesn\'t exist.');
    });
    graph.handlers.set(SHEET, () => ({ name: 'Sheet1' }));

    expect(await runWith({ range: '2:5' })).toEqual({
      address: 'Sheet1!2:5',
      rowCount: 0,
      columnCount: 0,
      cellCount: 0,
      values: [],
      text: [],
      formulas: [],
      numberFormat: [],
      valueTypes: [],
    });
  });

  it('fails when the worksheet does not exist', async () => {
    const notFound = new GraphError(404, 'The requested resource doesn\'t exist.');
    graph.handlers.set(`${SHEET}/range(address='A:C')/usedRange(valuesOnly=true)`, () => {
      throw notFound;
    });
    graph.handlers.set(SHEET, () => {
      throw notFound;
    });

    await expect(runWith({ range: 'A:C' })).rejects.toBe(notFound);
  });

  it('passes on any other Microsoft error', async () => {
    const throttled = new GraphError(429, 'Too many requests');
    graph.handlers.set(`${SHEET}/range(address='A:C')/usedRange(valuesOnly=true)`, () => {
      throw throttled;
    });

    await expect(runWith({ range: 'A:C' })).rejects.toBe(throttled);
    expect(graph.requested).not.toContain(SHEET);
  });
});

function runWith({ range }: { range: string }) {
  return getRangeAction.run({
    ...createMockActionContext({
      propsValue: {
        storageSource: 'onedrive',
        siteId: undefined,
        documentId: undefined,
        workbookId: 'workbook-1',
        worksheetId: 'Sheet1',
        range,
      },
    }),
    auth: AUTH,
  });
}

const SHEET = '/me/drive/items/workbook-1/workbook/worksheets/Sheet1';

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
