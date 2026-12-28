// @vitest-environment jsdom
import {
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'en' } }),
}));
vi.mock('@/components/providers/telemetry-provider', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: undefined }) },
}));
vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: { useCurrentPlatform: () => ({ platform: { plan: {} } }) },
}));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'project_a' },
}));
vi.mock('@/features/platform-admin/hooks/ai-provider-hooks', () => ({
  aiProviderQueries: { useProjectAiProviders: () => ({ data: [] }) },
}));

const list = vi.fn();
vi.mock('@/features/pieces/api/pieces-api', () => ({
  piecesApi: { list: () => list() },
}));

import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import {
  PieceSelectorTabsProvider,
  PieceSelectorTabType,
} from '@/features/pieces/stores/piece-selector-tabs-provider';

describe('usePiecesSearch when the pieces request fails', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    list.mockReset();
    notifyManager.setScheduler((callback) => callback());
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('reports a loading error when the first load fails', async () => {
    list.mockRejectedValue(new Error('pieces request failed'));

    const { result } = renderSearch();

    await waitFor(() => expect(result.current.isLoadingError).toBe(true));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.data).toEqual([]);
  });

  it('keeps the cached results when a refresh fails', async () => {
    list.mockResolvedValue([]);
    const { result } = renderSearch();
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    const cachedResults = result.current.data;

    list.mockRejectedValue(new Error('pieces request failed'));
    await act(() => result.current.refetch());

    expect(list).toHaveBeenCalledTimes(2);
    expect(result.current.isLoadingError).toBe(false);
    expect(result.current.data).toEqual(cachedResults);
  });

  function renderSearch() {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <PieceSelectorTabsProvider
          initiallySelectedTab={PieceSelectorTabType.NONE}
          onTabChange={() => undefined}
        >
          {children}
        </PieceSelectorTabsProvider>
      </QueryClientProvider>
    );
    return renderHook(
      () =>
        piecesHooks.usePiecesSearch({
          searchQuery: 'code',
          type: 'action',
          shouldCaptureEvent: false,
        }),
      { wrapper },
    );
  }
});
