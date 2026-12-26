// @vitest-environment jsdom
import {
  FlowActionType,
  FlowTriggerType,
  FlowVersion,
  FlowVersionState,
  SampleDataFileType,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('@/features/flows/api/sample-data-api', () => ({
  sampleDataApi: {
    get: (request: { stepName: string; type: SampleDataFileType }) =>
      get(request),
  },
}));

import { sampleDataHooks } from '@/features/flows/hooks/sample-data-hooks';

describe('useSampleDataForFlow', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    get.mockReset();
    get.mockImplementation(({ stepName }: { stepName: string }) =>
      Promise.resolve({ from: stepName }),
    );
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('only requests steps that have a saved sample data file', async () => {
    const flowVersion = buildFlowVersion();

    const { result } = renderHook(
      () => sampleDataHooks.useSampleDataForFlow(flowVersion, PROJECT_ID),
      { wrapper: wrapperFor(queryClient) },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][0]).toMatchObject({
      stepName: 'step_1',
      type: SampleDataFileType.OUTPUT,
    });
    expect(result.current.data).toEqual({
      trigger: {},
      step_1: { from: 'step_1' },
      step_2: {},
    });
  });
});

function wrapperFor(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function buildFlowVersion(): FlowVersion {
  return {
    id: 'flow_version_1',
    created: '2026-12-10T00:00:00.000Z',
    updated: '2026-12-10T00:00:00.000Z',
    flowId: 'flow_1',
    displayName: 'Big flow',
    schemaVersion: null,
    notes: [],
    updatedBy: null,
    valid: true,
    state: FlowVersionState.DRAFT,
    connectionIds: [],
    agentIds: [],
    backupFiles: null,
    trigger: {
      name: 'trigger',
      displayName: 'Manual',
      type: FlowTriggerType.EMPTY,
      valid: true,
      lastUpdatedDate: '2026-12-10T00:00:00.000Z',
      settings: {},
      nextAction: {
        name: 'step_1',
        displayName: 'Tested step',
        type: FlowActionType.CODE,
        valid: true,
        lastUpdatedDate: '2026-12-10T00:00:00.000Z',
        settings: {
          sourceCode: { code: '', packageJson: '{}' },
          input: {},
          sampleData: {
            sampleDataFileId: 'file_1',
            lastTestDate: '2026-12-10T00:00:00.000Z',
          },
        },
        nextAction: {
          name: 'step_2',
          displayName: 'Untested step',
          type: FlowActionType.CODE,
          valid: true,
          lastUpdatedDate: '2026-12-10T00:00:00.000Z',
          settings: {
            sourceCode: { code: '', packageJson: '{}' },
            input: {},
          },
        },
      },
    },
  };
}

const PROJECT_ID = 'project_1';
