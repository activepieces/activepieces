/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const { listMock } = vi.hoisted(() => ({ listMock: vi.fn() }));

vi.mock('@/features/platform-admin/api/workers-api', () => ({
  workersApi: { list: listMock },
}));

const { workersQueries } = await import(
  '@/features/platform-admin/hooks/workers-hooks'
);

afterEach(() => {
  vi.useRealTimers();
});

it('stops refetching while the first load has failed, so the error stays up', async () => {
  vi.useFakeTimers();
  listMock.mockRejectedValue(new Error('down'));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  const { result } = renderHook(() => workersQueries.useWorkerMachines(), {
    wrapper,
  });
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(result.current.isLoadingError).toBe(true);

  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(listMock).toHaveBeenCalledTimes(1);
  expect(result.current.isLoadingError).toBe(true);
});
