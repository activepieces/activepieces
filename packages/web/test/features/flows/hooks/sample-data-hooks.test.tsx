// @vitest-environment jsdom
import {
  FlowActionType,
  FlowTriggerType,
  FlowVersion,
  FlowVersionState,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleDataApi } from '@/features/flows/api/sample-data-api';
import { sampleDataHooks } from '@/features/flows/hooks/sample-data-hooks';

vi.mock('@/features/flows/api/sample-data-api', () => ({
  sampleDataApi: { get: vi.fn() },
}));

const mockedGet = vi.mocked(sampleDataApi.get);

describe('sampleDataHooks.useSampleDataForFlow', () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it('fetches only steps that have a sample data file and fills the rest with an empty object', async () => {
    mockedGet.mockResolvedValue({ tested: true });
    const flowVersion = buildFlowVersion();

    const { result } = renderHook(
      () => sampleDataHooks.useSampleDataForFlow(flowVersion, 'project-1'),
      { wrapper: buildWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(mockedGet).toHaveBeenCalledWith(
      expect.objectContaining({ stepName: 'step_1' }),
    );
    expect(result.current.data).toEqual({
      trigger: {},
      step_1: { tested: true },
      step_2: {},
    });
  });
});

function buildWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function buildFlowVersion(): FlowVersion {
  return {
    id: 'version-1',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    flowId: 'flow-1',
    displayName: 'Flow',
    updatedBy: null,
    valid: true,
    schemaVersion: null,
    agentIds: [],
    connectionIds: [],
    backupFiles: null,
    notes: [],
    state: FlowVersionState.DRAFT,
    trigger: {
      name: 'trigger',
      displayName: 'Trigger',
      type: FlowTriggerType.EMPTY,
      valid: true,
      settings: {},
      lastUpdatedDate: '2026-01-01T00:00:00.000Z',
      nextAction: {
        name: 'step_1',
        displayName: 'Step 1',
        type: FlowActionType.CODE,
        valid: true,
        skip: false,
        lastUpdatedDate: '2026-01-01T00:00:00.000Z',
        settings: {
          sourceCode: { code: '', packageJson: '{}' },
          input: {},
          sampleData: {
            sampleDataFileId: 'file-1',
            lastTestDate: '2026-01-01T00:00:00.000Z',
          },
        },
        nextAction: {
          name: 'step_2',
          displayName: 'Step 2',
          type: FlowActionType.CODE,
          valid: true,
          skip: false,
          lastUpdatedDate: '2026-01-01T00:00:00.000Z',
          settings: {
            sourceCode: { code: '', packageJson: '{}' },
            input: {},
          },
        },
      },
    },
  };
}
