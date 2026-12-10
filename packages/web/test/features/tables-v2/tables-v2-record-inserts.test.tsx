// @vitest-environment jsdom
import { SeekPage } from '@activepieces/core-utils';
import {
  FieldType,
  TableV2FieldResponse,
  TableV2Record,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { tablesV2Api } from '@/features/tables-v2/api/tables-v2-api';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';
import { tablesV2RecordHooks } from '@/features/tables-v2/hooks/tables-v2-record-hooks';
import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';

vi.mock('@/features/tables-v2/api/tables-v2-api', () => ({
  tablesV2Api: {
    listRecords: vi.fn(),
    insertRecords: vi.fn(),
    updateRecords: vi.fn(),
  },
}));

describe('Tables v2 view records cache after an insert', () => {
  it('a direct insert adds the new records to the end of the last loaded page', () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [['r1', 'r2'], ['r3']] });
    vi.mocked(tablesV2Api.insertRecords).mockReturnValue(new Promise(() => undefined));

    const [shown] = insertAtEnd(result);

    expect(viewRecordIds(queryClient)).toEqual([['r1', 'r2'], ['r3', shown.id]]);
  });

  it('an insert from the sheet leaves the view records cache as it was', async () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [['r1', 'r2']] });

    await insertRecord({ result, id: 'r3' });

    expect(viewRecordIds(queryClient)).toEqual([['r1', 'r2']]);
  });

  it('an insert does not reload the current view', async () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [['r1']] });

    await insertRecord({ result, id: 'r2' });

    expect(queryClient.getQueryState(viewKey())?.isInvalidated).toBe(false);
    expect(tablesV2Api.listRecords).not.toHaveBeenCalled();
  });

  it('restoring records after an undo of a delete sends their ids and marks the current view stale', async () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [['r1']] });
    vi.mocked(tablesV2Api.insertRecords).mockResolvedValue({
      records: [record('r2')],
    });

    act(() => result.current.restoreRecords([{ id: 'r2', fields: {} }]));

    await waitFor(() =>
      expect(queryClient.getQueryState(viewKey())?.isInvalidated).toBe(true),
    );
    expect(tablesV2Api.insertRecords).toHaveBeenCalledWith({
      tableExternalId: VIEW.tableExternalId,
      request: { records: [{ id: 'r2', fields: {} }], typecast: true },
    });
  });
});

describe('Tables v2 direct insert without waiting for the server', () => {
  it('puts the record in the view cache before the request resolves, with the id that is sent', async () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [['r1']] });
    vi.mocked(tablesV2Api.insertRecords).mockReturnValue(new Promise(() => undefined));

    const [shown] = insertAtEnd(result);

    expect(viewRecordIds(queryClient)).toEqual([['r1', shown.id]]);
    expect(viewRecordFields(queryClient)?.[1]).toEqual({ name: 'ann' });
    await waitFor(() =>
      expect(tablesV2Api.insertRecords).toHaveBeenCalledWith({
        tableExternalId: VIEW.tableExternalId,
        request: { records: [{ id: shown.id, fields: { name: 'ann' } }], typecast: true },
      }),
    );
  });

  it('sends a cell save for the new record only after the insert', async () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [[]] });
    let finishInsert: () => void = () => undefined;
    vi.mocked(tablesV2Api.insertRecords).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishInsert = () => resolve({ records: [] });
        }),
    );
    vi.mocked(tablesV2Api.updateRecords).mockResolvedValue({ records: [] });

    const [shown] = insertAtEnd(result);
    act(() =>
      result.current.saveCells.mutate([
        { rowId: shown.id, columnId: 'name', previousValue: 'ann', newValue: 'bob' },
      ]),
    );
    await waitFor(() => expect(tablesV2Api.insertRecords).toHaveBeenCalled());
    expect(tablesV2Api.updateRecords).not.toHaveBeenCalled();

    await act(async () => finishInsert());

    await waitFor(() =>
      expect(tablesV2Api.updateRecords).toHaveBeenCalledWith({
        tableExternalId: VIEW.tableExternalId,
        request: { records: [{ id: shown.id, fields: { name: 'bob' } }] },
      }),
    );
  });

  it('removes the record from the view cache when the insert fails', async () => {
    const { result, queryClient } = renderInsertHooks();
    seedViewPages({ queryClient, pages: [['r1']] });
    vi.mocked(tablesV2Api.insertRecords).mockRejectedValue(httpError(400));

    const [shown] = insertAtEnd(result);
    expect(viewRecordIds(queryClient)).toEqual([['r1', shown.id]]);

    await waitFor(() => expect(viewRecordIds(queryClient)).toEqual([['r1']]));
    expect(tablesV2Api.insertRecords).toHaveBeenCalledTimes(1);
  });
});

function insertAtEnd(
  result: ReturnType<typeof renderInsertHooks>['result'],
): TableV2Record[] {
  let shown: TableV2Record[] = [];
  act(() => {
    shown = result.current.insertRecordsShownAtOnceInGrid({
      count: 1,
      filledFields: { name: 'ann' },
    });
  });
  return shown;
}

function httpError(status: number): AxiosError {
  return new AxiosError('Request failed', undefined, undefined, undefined, {
    data: {},
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });
}

async function insertRecord({
  result,
  id,
}: {
  result: ReturnType<typeof renderInsertHooks>['result'];
  id: string;
}): Promise<TableV2Record[]> {
  vi.mocked(tablesV2Api.insertRecords).mockResolvedValue({
    records: [record(id)],
  });
  let inserted: TableV2Record[] = [];
  await act(async () => {
    inserted = await result.current.insertRecords.mutateAsync([
      { fields: {} },
    ]);
  });
  await waitFor(() => expect(result.current.insertRecords.isSuccess).toBe(true));
  return inserted;
}

function renderInsertHooks() {
  vi.mocked(tablesV2Api.listRecords).mockReset();
  vi.mocked(tablesV2Api.insertRecords).mockReset();
  vi.mocked(tablesV2Api.updateRecords).mockReset();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(
    tablesV2QueryKeys.fields({ tableExternalId: VIEW.tableExternalId }),
    [NAME_FIELD],
  );
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TableV2ViewStoreProvider tableExternalId={VIEW.tableExternalId}>
          {children}
        </TableV2ViewStoreProvider>
      </QueryClientProvider>
    );
  }
  const rendered = renderHook(
    () => ({
      insertRecords: tablesV2RecordHooks.useInsertRecords(),
      insertRecordsShownAtOnceInGrid: tablesV2RecordHooks.useInsertRecordsShownAtOnceInGrid(),
      restoreRecords: tablesV2RecordHooks.useRestoreRecords(),
      saveCells: tablesV2RecordHooks.useSaveCellChanges(),
    }),
    { wrapper: Wrapper },
  );
  return { ...rendered, queryClient };
}

function seedViewPages({
  queryClient,
  pages,
}: {
  queryClient: QueryClient;
  pages: string[][];
}) {
  queryClient.setQueryData(viewKey(), pagesOf(pages));
}

function viewRecordIds(queryClient: QueryClient): string[][] | undefined {
  return queryClient
    .getQueryData<ReturnType<typeof pagesOf>>(viewKey())
    ?.pages.map((page) => page.data.map((item) => item.id));
}

function viewRecordFields(
  queryClient: QueryClient,
): Record<string, unknown>[] | undefined {
  return queryClient
    .getQueryData<ReturnType<typeof pagesOf>>(viewKey())
    ?.pages.flatMap((page) => page.data.map((item) => item.fields));
}

function pagesOf(pages: string[][]) {
  return {
    pages: pages.map(
      (ids): SeekPage<TableV2Record> => ({
        data: ids.map(record),
        next: null,
        previous: null,
      }),
    ),
    pageParams: pages.map(() => undefined),
  };
}

function viewKey() {
  return tablesV2QueryKeys.viewRecords(VIEW);
}

function record(id: string): TableV2Record {
  return {
    id,
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z',
    fields: {},
  };
}

const VIEW = { tableExternalId: 'tbl_people', sort: [], filters: undefined };

const NAME_FIELD: TableV2FieldResponse = {
  id: 'fld_name',
  created: '2026-12-01T00:00:00.000Z',
  updated: '2026-12-01T00:00:00.000Z',
  tableId: 'tbl_1',
  externalId: 'name',
  name: 'Name',
  type: FieldType.TEXT,
  description: null,
  position: 0,
};
