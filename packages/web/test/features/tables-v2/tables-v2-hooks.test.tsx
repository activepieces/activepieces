// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { tablesV2Api } from '@/features/tables-v2/api/tables-v2-api';
import { tablesV2Hooks } from '@/features/tables-v2/hooks/tables-v2-hooks';
import { authenticationSession } from '@/lib/authentication-session';

describe('tablesV2Hooks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not show the Table of the previous project while the next one loads', async () => {
    const projectId = vi
      .spyOn(authenticationSession, 'getProjectId')
      .mockReturnValue('project-a');
    vi.spyOn(tablesV2Api, 'get')
      .mockResolvedValueOnce(tableNamed('Table of project A'))
      .mockReturnValueOnce(new Promise(() => undefined));
    const { result, rerender } = renderHook(
      () => tablesV2Hooks.useTable({ tableExternalId: 'same-external-id' }),
      { wrapper: createWrapper() },
    );
    await waitFor(() => {
      expect(result.current.data?.name).toBe('Table of project A');
    });

    projectId.mockReturnValue('project-b');
    rerender();

    expect(result.current.data).toBeUndefined();
  });
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function tableNamed(name: string) {
  return {
    id: 'table-id',
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z',
    projectId: 'project',
    folderId: null,
    externalId: 'same-external-id',
    name,
    trigger: null,
    status: null,
    recordCount: 0,
    sourceTableId: null,
  };
}
