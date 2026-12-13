/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useChatCardFlow } from '@/app/routes/chat-with-ai/components/use-chat-card-flow';
import { flowsApi } from '@/features/flows/api/flows-api';

vi.mock('@/features/flows/api/flows-api', () => ({
  flowsApi: { get: vi.fn() },
}));

afterEach(() => {
  vi.clearAllMocks();
});

function failure(status: number): AxiosError {
  const error = new AxiosError('failed');
  error.response = { status } as AxiosError['response'];
  return error;
}

describe('useChatCardFlow', () => {
  it('says the flow is gone on a 404', async () => {
    vi.mocked(flowsApi.get).mockRejectedValueOnce(failure(404));
    const { result } = renderHook(() => useChatCardFlow({ flowId: 'f1' }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({ flow: null, isGone: true });
  });

  it('keeps other errors as errors, not as a gone flow', async () => {
    vi.mocked(flowsApi.get).mockRejectedValueOnce(failure(500));
    const { result } = renderHook(() => useChatCardFlow({ flowId: 'f1' }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  );
}
