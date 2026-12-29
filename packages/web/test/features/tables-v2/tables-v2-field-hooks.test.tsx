// @vitest-environment jsdom
import { FieldType, TableV2FieldResponse } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { tablesV2Api } from '@/features/tables-v2/api/tables-v2-api';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';
import { tablesV2FieldHooks } from '@/features/tables-v2/hooks/tables-v2-field-hooks';
import { tablesV2UiHooks } from '@/features/tables-v2/hooks/tables-v2-ui-hooks';
import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';

vi.mock('@/features/tables-v2/api/tables-v2-api', () => ({
  tablesV2Api: {
    listFields: vi.fn(),
    updateField: vi.fn(),
  },
}));

describe('Tables v2 Field moves', () => {
  it('keeps a moved column in place when a Fields reload from before the move answers late, then reloads the Fields', async () => {
    const server = fakeServer();
    const { result, queryClient } = renderFieldHooks();
    act(() => {
      queryClient.refetchQueries({ queryKey: FIELDS_KEY }).catch(() => undefined);
    });
    await waitFor(() => expect(server.listCallCount()).toBe(1));

    act(() => result.current.moveField.mutate({ field: NAME, position: 1 }));
    await waitFor(() => expect(tablesV2Api.updateField).toHaveBeenCalled());
    server.answerList();
    expect(shownOrder(result.current)).toEqual(['note', 'name']);

    server.finishMove();
    await waitFor(() => expect(server.listCallCount()).toBe(2));
    server.answerList();
    await waitFor(() => expect(queryClient.isFetching({ queryKey: FIELDS_KEY })).toBe(0));
    expect(shownOrder(result.current)).toEqual(['note', 'name']);
  });

  it('reloads the Fields only after the changes queued behind a move are saved, so a rename made during the move keeps its name', async () => {
    const server = fakeServer();
    const { result, queryClient } = renderFieldHooks();

    act(() => result.current.moveField.mutate({ field: NAME, position: 1 }));
    await waitFor(() => expect(tablesV2Api.updateField).toHaveBeenCalled());
    const queuedChange = startQueuedChange(queryClient);

    server.finishMove();
    await waitFor(() => expect(queuedChange.hasStarted()).toBe(true));
    await act(async () => undefined);
    expect(server.listCallCount()).toBe(0);

    queuedChange.finish();
    await waitFor(() => expect(server.listCallCount()).toBe(1));
  });

  it('takes the undo step of a move back out when the move fails', async () => {
    const server = fakeServer();
    const { result } = renderFieldHooks();

    act(() => result.current.moveField.mutate({ field: NAME, position: 1 }));
    expect(result.current.store.getState().undoEntries).toHaveLength(1);
    await waitFor(() => expect(tablesV2Api.updateField).toHaveBeenCalled());
    server.failMove();

    await waitFor(() => expect(result.current.store.getState().undoEntries).toHaveLength(0));
  });
});

function fakeServer() {
  let storedFields = [NAME, NOTE];
  const listAnswers: (() => void)[] = [];
  let finishMove = () => undefined;
  let failMove = () => undefined;
  vi.mocked(tablesV2Api.listFields).mockImplementation(() => {
    const fieldsAtRequest = storedFields;
    return new Promise((resolve) => {
      listAnswers.push(() => resolve(fieldsAtRequest));
    });
  });
  vi.mocked(tablesV2Api.updateField).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        finishMove = () => {
          storedFields = [
            { ...NOTE, position: 0 },
            { ...NAME, position: 1 },
          ];
          resolve({ ...NAME, position: 1 });
        };
        failMove = () => reject(new Error('the move failed'));
      }),
  );
  return {
    answerList: () => act(() => listAnswers.shift()?.()),
    finishMove: () => act(() => finishMove()),
    failMove: () => act(() => failMove()),
    listCallCount: () => vi.mocked(tablesV2Api.listFields).mock.calls.length,
  };
}

function startQueuedChange(queryClient: QueryClient) {
  let started = false;
  let finish: () => void = () => undefined;
  queryClient
    .getMutationCache()
    .build(queryClient, {
      ...tablesV2QueryKeys.pendingChangesMutationOptions({
        tableExternalId: TABLE,
      }),
      mutationFn: () => {
        started = true;
        return new Promise<void>((resolve) => {
          finish = () => resolve();
        });
      },
    })
    .execute(undefined)
    .catch(() => undefined);
  return {
    hasStarted: () => started,
    finish: () => act(() => finish()),
  };
}

function renderFieldHooks() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(FIELDS_KEY, [NAME, NOTE]);
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TableV2ViewStoreProvider tableExternalId={TABLE}>
          {children}
        </TableV2ViewStoreProvider>
      </QueryClientProvider>
    );
  }
  const rendered = renderHook(
    () => ({
      fields: tablesV2UiHooks.useLoadedFields(),
      moveField: tablesV2FieldHooks.useMoveField(),
      store: tablesV2UiHooks.useTableViewStore(),
    }),
    { wrapper: Wrapper },
  );
  return { ...rendered, queryClient };
}

function shownOrder({
  fields,
}: ReturnType<typeof renderFieldHooks>['result']['current']): string[] {
  return fields.map((field) => field.externalId);
}

function textField({
  externalId,
  position,
}: {
  externalId: string;
  position: number;
}): TableV2FieldResponse {
  return {
    id: `fld_${externalId}`,
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z',
    tableId: TABLE,
    externalId,
    name: externalId,
    type: FieldType.TEXT,
    description: null,
    position,
  };
}

const TABLE = 'tbl_people';
const FIELDS_KEY = tablesV2QueryKeys.fields({ tableExternalId: TABLE });
const NAME = textField({ externalId: 'name', position: 0 });
const NOTE = textField({ externalId: 'note', position: 1 });
