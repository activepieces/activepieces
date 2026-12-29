// @vitest-environment jsdom
import { SeekPage } from '@activepieces/core-utils';
import {
  FieldType,
  TableV2FieldResponse,
  TableV2Record,
  TableV2SortOrder,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { tablesV2Api } from '@/features/tables-v2/api/tables-v2-api';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';
import { tablesV2RecordHooks } from '@/features/tables-v2/hooks/tables-v2-record-hooks';
import { tablesV2UiHooks } from '@/features/tables-v2/hooks/tables-v2-ui-hooks';
import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';

vi.mock('@/features/tables-v2/api/tables-v2-api', () => ({
  tablesV2Api: {
    listRecords: vi.fn(),
    updateRecords: vi.fn(),
  },
}));

describe('Tables v2 records list reloads', () => {
  it('a reload that runs during a save does not put the old value back', async () => {
    const server = fakeServer({ name: 'Zulu' });
    const { result } = renderRecordHooks();
    await waitFor(() => expect(server.listCallCount()).toBe(1));
    server.answerList();
    await waitFor(() => expect(shownName(result.current)).toBe('Zulu'));

    act(() => {
      result.current.recordPages.refetch().catch(() => undefined);
    });
    await waitFor(() => expect(server.listCallCount()).toBe(2));
    act(() =>
      result.current.saveCells.mutate([
        {
          rowId: RECORD_ID,
          columnId: 'name',
          previousValue: 'Zulu',
          newValue: 'Alpha',
        },
      ]),
    );
    await waitFor(() => expect(tablesV2Api.updateRecords).toHaveBeenCalled());
    server.answerList();
    expect(shownName(result.current)).toBe('Alpha');
    expect(server.listCallCount()).toBe(2);

    server.finishSave();
    await waitFor(() => expect(server.listCallCount()).toBe(3));
    server.answerList();
    await waitFor(() => expect(result.current.recordPages.isFetching).toBe(false));
    expect(shownName(result.current)).toBe('Alpha');
  });

  it('reloads the sorted view once when an earlier queued save changed the sorted field and the last one did not', async () => {
    const server = fakeServer({ name: 'Zulu' });
    const { result } = renderRecordHooks({ fields: [textField('name'), textField('note')] });
    await waitFor(() => expect(server.listCallCount()).toBe(1));
    act(() =>
      result.current.store.getState().applyViewSettingsWithoutHistoryEntry({
        sort: [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }],
      }),
    );
    await waitFor(() => expect(server.listCallCount()).toBe(2));
    server.answerList();
    server.answerList();
    await waitFor(() => expect(shownName(result.current)).toBe('Zulu'));
    const saveCallCount = vi.mocked(tablesV2Api.updateRecords).mock.calls.length;

    act(() => {
      result.current.saveCells.mutate([
        { rowId: RECORD_ID, columnId: 'name', previousValue: 'Zulu', newValue: 'Alpha' },
      ]);
      result.current.saveCells.mutate([
        { rowId: RECORD_ID, columnId: 'note', previousValue: null, newValue: 'Hi' },
      ]);
    });
    await waitFor(() =>
      expect(vi.mocked(tablesV2Api.updateRecords).mock.calls.length).toBe(saveCallCount + 1),
    );
    server.finishSave();
    await waitFor(() =>
      expect(vi.mocked(tablesV2Api.updateRecords).mock.calls.length).toBe(saveCallCount + 2),
    );
    expect(server.listCallCount()).toBe(2);
    server.finishSave();

    await waitFor(() => expect(server.listCallCount()).toBe(3));
  });

  it('reloads the view after a failed save, so values the server already stored show', async () => {
    const server = fakeServer({ name: 'Zulu' });
    const { result } = renderRecordHooks();
    await waitFor(() => expect(server.listCallCount()).toBe(1));
    server.answerList();
    await waitFor(() => expect(shownName(result.current)).toBe('Zulu'));

    act(() =>
      result.current.saveCells.mutate([
        { rowId: RECORD_ID, columnId: 'name', previousValue: 'Zulu', newValue: 'Alpha' },
      ]),
    );
    await waitFor(() => expect(tablesV2Api.updateRecords).toHaveBeenCalled());
    server.failSaveAfterStoring();

    await waitFor(() => expect(server.listCallCount()).toBe(2));
    server.answerList();
    await waitFor(() => expect(shownName(result.current)).toBe('Alpha'));
  });
});

function fakeServer({ name }: { name: string }) {
  let storedName = name;
  const listAnswers: (() => void)[] = [];
  let finishSave = () => undefined;
  let failSaveAfterStoring = () => undefined;
  vi.mocked(tablesV2Api.listRecords).mockImplementation(() => {
    const nameAtRequest = storedName;
    return new Promise((resolve) => {
      listAnswers.push(() => resolve(recordPage({ name: nameAtRequest })));
    });
  });
  vi.mocked(tablesV2Api.updateRecords).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        finishSave = () => {
          storedName = 'Alpha';
          resolve({ records: [] });
        };
        failSaveAfterStoring = () => {
          storedName = 'Alpha';
          reject(new Error('the next chunk failed'));
        };
      }),
  );
  return {
    answerList: () => act(() => listAnswers.shift()?.()),
    finishSave: () => act(() => finishSave()),
    failSaveAfterStoring: () => act(() => failSaveAfterStoring()),
    listCallCount: () => vi.mocked(tablesV2Api.listRecords).mock.calls.length,
  };
}

function renderRecordHooks({
  fields = [],
}: { fields?: TableV2FieldResponse[] } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(
    tablesV2QueryKeys.fields({ tableExternalId: TABLE }),
    fields,
  );
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TableV2ViewStoreProvider tableExternalId={TABLE}>
          {children}
        </TableV2ViewStoreProvider>
      </QueryClientProvider>
    );
  }
  return renderHook(
    () => ({
      recordPages: tablesV2RecordHooks.useRecordPages(),
      saveCells: tablesV2RecordHooks.useSaveCellChanges(),
      store: tablesV2UiHooks.useTableViewStore(),
    }),
    { wrapper: Wrapper },
  );
}

function shownName({
  recordPages,
}: ReturnType<typeof renderRecordHooks>['result']['current']): unknown {
  return recordPages.data?.pages[0].data[0]?.fields.name;
}

function recordPage({ name }: { name: string }): SeekPage<TableV2Record> {
  return {
    data: [
      {
        id: RECORD_ID,
        created: '2026-12-01T00:00:00.000Z',
        updated: '2026-12-01T00:00:00.000Z',
        fields: { name },
      },
    ],
    next: null,
    previous: null,
  };
}

function textField(externalId: string): TableV2FieldResponse {
  return {
    id: `fld_${externalId}`,
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z',
    tableId: TABLE,
    externalId,
    name: externalId,
    type: FieldType.TEXT,
    description: null,
    position: 0,
  };
}

const RECORD_ID = 'rec_alpha';
const TABLE = 'tbl_people';
