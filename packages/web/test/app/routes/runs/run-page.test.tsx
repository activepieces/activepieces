/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FlowRunPage } from '@/app/routes/runs/id';

vi.mock('@/features/flow-runs', () => ({
  flowRunsApi: {
    getPopulated: async (runId: string) => ({
      id: runId,
      flowId: `flow-of-${runId}`,
      flowVersionId: `version-of-${runId}`,
    }),
  },
}));

vi.mock('@/features/flows', () => ({
  flowsApi: {
    get: async (flowId: string) => ({
      id: flowId,
      projectId: 'project-1',
      version: { id: `version-of-${flowId}` },
    }),
  },
  sampleDataHooks: {
    useSampleDataForFlow: () => ({ data: {}, isLoading: false }),
    useSampleDataInputForFlow: () => ({ data: {}, isLoading: false }),
  },
}));

vi.mock('@/app/builder', () => ({ BuilderPage: () => null }));

vi.mock('@/app/builder/state/builder-state-provider', async () => {
  const { useRef } = await import('react');
  return {
    BuilderStateProvider: ({ run }: { run: { id: string } }) => {
      const runOfStore = useRef(run);
      return <div>store of {runOfStore.current.id}</div>;
    },
  };
});

afterEach(() => {
  cleanup();
});

describe('run page', () => {
  it('shows the run in the URL after a return to a run that is already loaded', async () => {
    const router = createMemoryRouter(
      [{ path: '/projects/:projectId/runs/:runId', element: <FlowRunPage /> }],
      { initialEntries: ['/projects/project-1/runs/parent-run'] },
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('store of parent-run')).toBeTruthy();

    await act(() => router.navigate('/projects/project-1/runs/child-run'));
    expect(await screen.findByText('store of child-run')).toBeTruthy();

    await act(() => router.navigate('/projects/project-1/runs/parent-run'));
    expect(await screen.findByText('store of parent-run')).toBeTruthy();
  });
});
