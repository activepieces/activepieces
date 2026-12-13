import { AppConnectionType } from '@activepieces/pieces-framework';
import { describe, expect, it, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { getWorksheetRowsAction } from '../src/lib/actions/get-worksheet-rows';
import { createRowKeyer } from '../src/lib/common/helpers';

vi.mock('@microsoft/microsoft-graph-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@microsoft/microsoft-graph-client')>();
  return {
    ...original,
    Client: {
      initWithMiddleware: () => ({
        api: (url: string) => ({
          get: async () => (url.includes("A1:ZZ1") ? { values: [HEADER], columnIndex: 0 } : RANGE),
        }),
      }),
    },
  };
});

describe('Get Worksheet Rows', () => {
  it('starts after the header row when First Data Row is empty', async () => {
    expect(names(await getRows({ headerRow: 1 }))).toEqual(['Ann', 'Cy', 'Bob']);
  });

  it('returns cell text, not raw values', async () => {
    const [ann] = await getRows({ headerRow: 1 });
    expect(ann).toMatchObject({ Amount: '1,234', Joined: '11/28/2026' });
  });

  it.each([
    ['NUMBER_IS_GREATER_THAN', 1, '1000', ['Ann', 'Bob']],
    ['NUMBER_IS_EQUAL_TO', 1, '1234', ['Ann']],
    ['NUMBER_IS_LESS_THAN', 2, '5', ['Ann']],
    ['NUMBER_IS_EQUAL_TO', 2, '0', []],
    ['NUMBER_IS_EQUAL_TO', 1, '1,234', ['Ann']],
    ['DATE_IS_AFTER', 3, '2026-11-15', ['Ann', 'Cy']],
    ['DATE_IS_BEFORE', 3, '2026-11-15', ['Bob']],
    ['DATE_IS_EQUAL', 3, '2026-12-11', ['Cy']],
    ['TEXT_IN_LIST', 0, 'Ann, Cy', ['Ann', 'Cy']],
    ['TEXT_IN_LIST', 0, '["Ann","Cy"]', ['Ann', 'Cy']],
    ['TEXT_NOT_IN_LIST', 0, 'Ann, Cy', ['Bob']],
    ['TEXT_IN_LIST', 0, '"Ann"', ['Ann']],
    ['TEXT_NOT_IN_LIST', 0, '"Ann"', ['Cy', 'Bob']],
    ['TEXT_IN_LIST', 2, '3.0', ['Ann']],
    ['TEXT_NOT_IN_LIST', 2, '3.0', ['Cy', 'Bob']],
  ])('%s on column %i with %j', async (filterOperator, filterColumn, filterValue, expected) => {
    const rows = await getRows({
      headerRow: 1,
      useFilter: true,
      filterList: { filter: [{ filterColumn, filterOperator, filterValue }] },
    });
    expect(names(rows)).toEqual(expected);
  });
});

describe('createRowKeyer', () => {
  it('keeps every column when headers repeat or are blank', () => {
    expect(
      createRowKeyer({ headers: ['Name', 'Tag', 'Tag', '', ''], startColumnIndex: 0 })(['Ann', 't1', 't2', 'x', 'y']),
    ).toEqual({ Name: 'Ann', 'Tag (B)': 't1', Tag: 't2', D: 'x', '': 'y' });
  });

  it('uses the sheet column letters when the range starts after column A', () => {
    expect(createRowKeyer({ headers: ['Tag', 'Tag'], startColumnIndex: 2 })([1, 2])).toEqual({ 'Tag (C)': 1, Tag: 2 });
  });

  it('never names a column the same as another header', () => {
    expect(
      createRowKeyer({ headers: ['Tag', 'Tag', 'Tag (A)', '', '', 'D'], startColumnIndex: 0 })([1, 2, 3, 4, 5, 6]),
    ).toEqual({ 'Tag (A) (A)': 1, Tag: 2, 'Tag (A)': 3, 'D (D)': 4, '': 5, D: 6 });
  });

  it('keeps a column headed __proto__', () => {
    const record = createRowKeyer({ headers: ['__proto__'], startColumnIndex: 0 })(['kept']);
    expect(Object.keys(record)).toEqual(['__proto__']);
  });
});

function names(rows: { Name?: unknown }[]) {
  return rows.map((row) => row.Name);
}

function getRows(props: Record<string, unknown>) {
  return getWorksheetRowsAction.run({
    ...createMockActionContext({
      propsValue: {
        storageSource: 'onedrive',
        siteId: undefined,
        documentId: undefined,
        workbookId: 'workbook-1',
        worksheetId: 'Sheet1',
        range: undefined,
        headerRow: undefined,
        firstDataRow: undefined,
        useFilter: false,
        filterList: {},
        ...props,
      },
    }),
    auth: AUTH,
  });
}

const HEADER = ['Name', 'Amount', 'Score', 'Joined'];

const RANGE = {
  columnIndex: 0,
  text: [
    HEADER,
    ['Ann', '1,234', '3', '11/28/2026'],
    ['Cy', '500', '', '12/11/2026'],
    ['Bob', '2,000', '8', '11/05/2026'],
  ],
  values: [
    HEADER,
    ['Ann', 1234, 3, 46354],
    ['Cy', 500, '', 46367],
    ['Bob', 2000, 8, 46331],
  ],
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
