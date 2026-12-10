// @vitest-environment jsdom
import { FolderDto, PopulatedFlow, Table } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listFlows = vi.fn();
const listFolders = vi.fn();
const listTables = vi.fn();
vi.mock('@/features/flows/api/flows-api', () => ({
  flowsApi: { list: (request: unknown) => listFlows(request) },
}));
vi.mock('@/features/folders/api/folders-api', () => ({
  foldersApi: { list: () => listFolders() },
}));
vi.mock('@/features/tables/api/tables-api', () => ({
  tablesApi: { list: (request: unknown) => listTables(request) },
}));

import { useAutomationsData } from '@/features/automations/hooks/use-automations-data';
import {
  AutomationsFilters,
  AutomationsKind,
  FolderView,
} from '@/features/automations/lib/types';

const flows = Array.from({ length: 25 }, (_, index) => ({
  id: `flow_${index}`,
  updated: `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
  folderId: index % 2 === 0 ? 'folder_1' : null,
  ownerId: null,
  version: { displayName: `Flow ${index}` },
})) as unknown as PopulatedFlow[];

const table = {
  id: 'table_1',
  updated: '2026-01-02T00:00:00.000Z',
  name: 'Leads',
  folderId: null,
} as unknown as Table;

const folder = {
  id: 'folder_1',
  displayName: 'Marketing',
  numberOfFlows: 13,
  numberOfTables: 0,
} as unknown as FolderDto;

const noFilters: AutomationsFilters = {
  searchTerm: '',
  statusFilter: [],
  connectionFilter: [],
  ownerFilter: [],
};

function render({
  kind = 'flow',
  folderView = { type: 'all' },
  filters = noFilters,
  page = 0,
  foldersEnabled = true,
}: {
  kind?: AutomationsKind;
  folderView?: FolderView;
  filters?: AutomationsFilters;
  page?: number;
  foldersEnabled?: boolean;
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    () =>
      useAutomationsData({
        projectId: 'test_project',
        kind,
        filters,
        folderView,
        pinnedIds: new Set(),
        sort: 'default',
        page,
        pageSize: 20,
        foldersEnabled,
      }),
    { wrapper },
  );
}

describe('useAutomationsData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listFolders.mockResolvedValue([folder]);
    listFlows.mockResolvedValue({ data: flows, next: null, previous: null });
    listTables.mockResolvedValue({ data: [table], next: null, previous: null });
  });

  it('lists every flow flat, newest first, one page at a time', async () => {
    const { result } = render({});
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.totalItems).toBe(25);
    expect(result.current.items).toHaveLength(20);
    expect(result.current.items[0].id).toBe('flow_24');
    expect(listTables).not.toHaveBeenCalled();
    expect(listFlows.mock.calls[0][0]).toMatchObject({ folderId: undefined });
  });

  it('shows the rest on the next page', async () => {
    const { result } = render({ page: 1 });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items).toHaveLength(5);
  });

  it('asks the server for one folder and keeps only its items', async () => {
    const { result } = render({
      folderView: { type: 'folder', folderId: 'folder_1' },
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(listFlows.mock.calls[0][0]).toMatchObject({ folderId: 'folder_1' });
    expect(
      result.current.items.every((item) => item.folderId === 'folder_1'),
    ).toBe(true);
  });

  it('lists tables on the tables page', async () => {
    const { result } = render({ kind: 'table' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(listFlows).not.toHaveBeenCalled();
    expect(result.current.items.map((item) => item.id)).toEqual(['table_1']);
  });

  it('ignores the folder view and skips folders when folders are hidden', async () => {
    const { result } = render({
      folderView: { type: 'folder', folderId: 'folder_1' },
      foldersEnabled: false,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(listFolders).not.toHaveBeenCalled();
    expect(result.current.totalItems).toBe(25);
  });

  it('reports a failed first load', async () => {
    listFlows.mockRejectedValue(new Error('boom'));
    const { result } = render({});
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
