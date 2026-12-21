// @vitest-environment jsdom
import { FlowStatus, PopulatedFlow } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import {
  ALL_ITEMS_KEY,
  allItemsHooks,
} from '@/features/all-items/hooks/use-all-items';
import { AllItemsEntry } from '@/features/all-items/lib/all-items-entries';

import { DAY_1, DAY_2, allItemsFixtures } from './all-items-fixtures';

describe('allItemsHooks.useSyncFlowStatus', () => {
  it('writes the new status and updated time into the cached cross-project list, leaving other flows alone', () => {
    const queryClient = new QueryClient();
    const toggled = flowOf(
      allItemsFixtures.flowEntry({ id: 'f1', publishedVersionId: 'v1' }),
    );
    const other = flowOf(allItemsFixtures.flowEntry({ id: 'f2' }));
    queryClient.setQueryData(FLOWS_KEY, [toggled, other]);

    const { result } = renderHook(() => allItemsHooks.useSyncFlowStatus(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    });
    result.current({ ...toggled, status: FlowStatus.ENABLED, updated: DAY_2 });

    const cached = queryClient.getQueryData<PopulatedFlow[]>(FLOWS_KEY);
    expect(cached?.[0]).toEqual({
      ...toggled,
      status: FlowStatus.ENABLED,
      updated: DAY_2,
    });
    expect(cached?.[1]).toEqual(other);
    expect(other.updated).toBe(DAY_1);
  });

  it('does nothing when the list has not been loaded', () => {
    const queryClient = new QueryClient();
    const { result } = renderHook(() => allItemsHooks.useSyncFlowStatus(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    });

    result.current(flowOf(allItemsFixtures.flowEntry({ id: 'f1' })));

    expect(queryClient.getQueryData(FLOWS_KEY)).toBeUndefined();
  });
});

function flowOf(entry: AllItemsEntry): PopulatedFlow {
  if (entry.kind !== 'flow') {
    throw new Error('expected a flow entry');
  }
  return entry.item.flow;
}

const FLOWS_KEY = [...ALL_ITEMS_KEY, 'flows'];
