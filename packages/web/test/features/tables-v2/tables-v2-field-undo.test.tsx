// @vitest-environment jsdom
import { FieldType, TableV2FieldResponse } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { tablesV2Api } from '@/features/tables-v2/api/tables-v2-api';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';
import { tablesV2FieldHooks } from '@/features/tables-v2/hooks/tables-v2-field-hooks';
import { tablesV2UiHooks } from '@/features/tables-v2/hooks/tables-v2-ui-hooks';
import { tablesV2UndoHooks } from '@/features/tables-v2/hooks/tables-v2-undo-hooks';
import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';

vi.mock('@/features/tables-v2/api/tables-v2-api', () => ({
  tablesV2Api: {
    createField: vi.fn(),
    deleteField: vi.fn(),
    restoreField: vi.fn(),
    updateField: vi.fn(),
  },
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: 100 }) },
}));

describe('Tables v2 Field changes in the undo history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('undo of a Field delete restores the Field, and redo deletes it again', async () => {
    vi.mocked(tablesV2Api.deleteField).mockResolvedValue(undefined);
    vi.mocked(tablesV2Api.restoreField).mockResolvedValue(NAME_FIELD);
    const { result } = renderFieldHooks(() => ({
      deleteField: tablesV2FieldHooks.useDeleteField(),
      undoRedo: tablesV2UndoHooks.useUndoRedo(),
    }));

    await act(() => result.current.deleteField.mutateAsync(NAME_FIELD));
    act(() => result.current.undoRedo.undo(NO_GRID));
    await waitFor(() =>
      expect(tablesV2Api.restoreField).toHaveBeenCalledWith({
        tableExternalId: TABLE,
        fieldExternalId: 'name',
      }),
    );

    act(() => result.current.undoRedo.redo(NO_GRID));
    await waitFor(() =>
      expect(tablesV2Api.deleteField).toHaveBeenCalledTimes(2),
    );
  });

  it('undo of a rename sends the old name, and the replay adds no new entry', async () => {
    vi.mocked(tablesV2Api.updateField).mockResolvedValue(NAME_FIELD);
    const { result } = renderFieldHooks(() => ({
      updateField: tablesV2FieldHooks.useUpdateField(),
      undoRedo: tablesV2UndoHooks.useUndoRedo(),
      undoEntries: tablesV2UiHooks.useTableViewStateContext(
        (state) => state.undoEntries,
      ),
      redoEntries: tablesV2UiHooks.useTableViewStateContext(
        (state) => state.redoEntries,
      ),
    }));

    act(() =>
      result.current.updateField.mutate({
        field: NAME_FIELD,
        request: { type: FieldType.TEXT, name: 'Full name' },
      }),
    );
    act(() => result.current.undoRedo.undo(NO_GRID));

    await waitFor(() =>
      expect(tablesV2Api.updateField).toHaveBeenLastCalledWith({
        tableExternalId: TABLE,
        fieldExternalId: 'name',
        request: { type: FieldType.TEXT, name: 'Name' },
      }),
    );
    expect(result.current.undoEntries).toHaveLength(0);
    expect(result.current.redoEntries).toHaveLength(1);
  });

  it('undo of a new Field deletes the Field that the server made', async () => {
    vi.mocked(tablesV2Api.createField).mockResolvedValue(NAME_FIELD);
    vi.mocked(tablesV2Api.deleteField).mockResolvedValue(undefined);
    const { result } = renderFieldHooks(() => ({
      createField: tablesV2FieldHooks.useCreateField(),
      undoRedo: tablesV2UndoHooks.useUndoRedo(),
    }));

    act(() =>
      result.current.createField.mutate({
        request: { type: FieldType.TEXT, name: 'Name' },
        position: 0,
      }),
    );
    act(() => result.current.undoRedo.undo(NO_GRID));

    await waitFor(() =>
      expect(tablesV2Api.deleteField).toHaveBeenCalledWith({
        tableExternalId: TABLE,
        fieldExternalId: 'name',
      }),
    );
  });

  it('a new option shows at once with the id that is sent, and redo sends the same id again', async () => {
    let finishFirstSave: (field: TableV2FieldResponse) => void = () =>
      undefined;
    vi.mocked(tablesV2Api.updateField)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirstSave = resolve;
          }),
      )
      .mockResolvedValue(STATUS_FIELD);
    const { result, queryClient } = renderFieldHooks(() => ({
      optionEdits: tablesV2FieldHooks.useOptionEdits({
        fieldExternalId: 'status',
      }),
      undoRedo: tablesV2UndoHooks.useUndoRedo(),
    }));

    act(() => {
      result.current.optionEdits.add('Done');
    });
    await waitFor(() =>
      expect(tablesV2Api.updateField).toHaveBeenCalledTimes(1),
    );
    const shownOption = statusOptionsIn(queryClient).find(
      (option) => option.value === 'Done',
    );
    const sentOptions = sentStatusOptions(0);
    await act(async () => finishFirstSave(STATUS_FIELD));

    expect(shownOption?.id).toBeDefined();
    expect(sentOptions.at(-1)).toMatchObject({
      id: shownOption?.id,
      value: 'Done',
    });

    act(() => result.current.undoRedo.undo(NO_GRID));
    await waitFor(() =>
      expect(tablesV2Api.updateField).toHaveBeenCalledTimes(2),
    );
    expect(sentStatusOptions(1).map((option) => option.value)).toEqual([
      'Open',
    ]);

    act(() => result.current.undoRedo.redo(NO_GRID));
    await waitFor(() =>
      expect(tablesV2Api.updateField).toHaveBeenCalledTimes(3),
    );
    expect(sentStatusOptions(2)).toEqual(sentOptions);
  });
});

function statusOptionsIn(queryClient: QueryClient) {
  const status = queryClient
    .getQueryData<TableV2FieldResponse[]>(
      tablesV2QueryKeys.fields({ tableExternalId: TABLE }),
    )
    ?.find((field) => field.externalId === 'status');
  return status?.type === FieldType.STATIC_DROPDOWN ? status.options : [];
}

function sentStatusOptions(callIndex: number) {
  const request = vi.mocked(tablesV2Api.updateField).mock.calls[callIndex]?.[0]
    .request;
  return request?.type === FieldType.STATIC_DROPDOWN
    ? request.settings?.options ?? []
    : [];
}

function renderFieldHooks<T>(useHooks: () => T) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  queryClient.setQueryData(
    tablesV2QueryKeys.fields({ tableExternalId: TABLE }),
    [NAME_FIELD, STATUS_FIELD],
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
  return { ...renderHook(useHooks, { wrapper: Wrapper }), queryClient };
}

const TABLE = 'tbl_people';
const NO_GRID = { applyHistoryEntry: vi.fn() };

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

const STATUS_FIELD: TableV2FieldResponse = {
  id: 'fld_status',
  created: '2026-12-01T00:00:00.000Z',
  updated: '2026-12-01T00:00:00.000Z',
  tableId: 'tbl_1',
  externalId: 'status',
  name: 'Status',
  type: FieldType.STATIC_DROPDOWN,
  description: null,
  position: 1,
  options: [{ id: 'opt_open', value: 'Open', color: null }],
};
