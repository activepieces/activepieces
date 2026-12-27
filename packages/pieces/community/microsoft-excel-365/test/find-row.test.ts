import { AppConnectionType } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { findRowAction } from '../src/lib/actions/find-row';

const graph = vi.hoisted(() => ({ requested: [] as { method: string; url: string }[] }));

vi.mock('@microsoft/microsoft-graph-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@microsoft/microsoft-graph-client')>();
  return {
    ...original,
    Client: {
      initWithMiddleware: () => ({
        api: (url: string) => ({
          get: async () => {
            graph.requested.push({ method: 'GET', url });
            if (url.startsWith(`${TABLE}/columns/`)) {
              return { index: HEADERS.indexOf(decodeURIComponent(url.split('/').pop() ?? '')) };
            }
            if (url === `${TABLE}/dataBodyRange`) {
              return BODY;
            }
            throw new Error(`unexpected request ${url}`);
          },
          post: async () => {
            graph.requested.push({ method: 'POST', url });
          },
        }),
      }),
    },
  };
});

describe('Find Row', () => {
  afterEach(() => {
    graph.requested.length = 0;
  });

  it('returns matching data rows only, never the header row', async () => {
    const rows = await findWith({ column: 'City', value: 'Paris' });

    expect(rows.map((row) => row.values[0][0])).toEqual(['Ann', 'Bob']);
    expect(rows[1]).toMatchObject({
      index: 3,
      cellAddresses: [['A4', 'B4', 'C4', 'D4']],
      text: [['Bob', '789', 'TRUE', 'Paris']],
      rowCount: 1,
      columnCount: 4,
    });
  });

  it('returns an empty list when nothing matches', async () => {
    expect(await findWith({ column: 'City', value: 'Tokyo' })).toEqual([]);
  });

  it.each([
    ['Name', "O'Brien", ["O'Brien"]],
    ['City', 'paris', ['Ann', 'Bob']],
    ['OrderId', '123', ['Ann']],
    ['Active', 'TRUE', ['Ann', 'Bob']],
    ['Active', 'false', ["O'Brien"]],
    ['Name', 'J*', []],
  ])('matches %s = %j as the whole cell, ignoring case', async (column, value, names) => {
    const rows = await findWith({ column, value });
    expect(rows.map((row) => row.values[0][0])).toEqual(names);
  });

  it('only reads the table, never applies or clears a filter', async () => {
    await findWith({ column: 'City', value: 'Paris' });
    expect(graph.requested.every(({ method }) => method === 'GET')).toBe(true);
  });
});

async function findWith({ column, value }: { column: string; value: string }) {
  return findRowAction.run({
    ...createMockActionContext({
      propsValue: {
        storageSource: 'onedrive',
        siteId: undefined,
        documentId: undefined,
        workbookId: 'workbook-1',
        worksheetId: 'Sheet1',
        tableId: 'table-1',
        lookup_column: column,
        lookup_value: value,
      },
    }),
    auth: AUTH,
  });
}

const TABLE = '/me/drive/items/workbook-1/workbook/tables/table-1';
const HEADERS = ['Name', 'OrderId', 'Active', 'City'];

const VALUES = [
  ['Ann', 123, true, 'Paris'],
  ["O'Brien", 456, false, 'Dublin'],
  ['Bob', 789, true, 'Paris'],
  ['J*nes', 1000, null, 'London'],
];
const TEXT = VALUES.map((row) => row.map((cell) => (typeof cell === 'boolean' ? String(cell).toUpperCase() : String(cell ?? ''))));

const BODY = {
  rowIndex: 1,
  columnIndex: 0,
  values: VALUES,
  text: TEXT,
  formulas: VALUES,
  numberFormat: VALUES.map((row) => row.map(() => 'General')),
  valueTypes: VALUES.map((row) => row.map(() => 'String')),
};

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
