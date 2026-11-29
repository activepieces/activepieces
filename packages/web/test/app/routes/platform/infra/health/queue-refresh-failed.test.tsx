/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document, jest-dom/prefer-to-have-text-content -- @testing-library/jest-dom is not a dependency of packages/web */
import { PlatformMetricsLive } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const { getQueueMetrics } = vi.hoisted(() => ({ getQueueMetrics: vi.fn() }));

vi.mock('i18next', () => {
  const t = (key: string, values?: Record<string, string | number>) =>
    Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      key,
    );
  return { default: { language: 'en', t }, t };
});

vi.mock('@/app/routes/platform/infra/health/lib/health-metrics-api', () => ({
  healthMetricsApi: {
    getQueueMetrics,
    getRunMetrics: vi.fn(),
    getHealthHistory: vi.fn(),
  },
}));

vi.mock('@/app/routes/platform/infra/health/components/queue-tab', () => ({
  QueueTab: ({ live }: { live: PlatformMetricsLive | undefined }) => (
    <div data-testid="queued">{live?.queued}</div>
  ),
}));

vi.mock('@/app/routes/platform/infra/health/components/runs-tab', () => ({
  RunsTab: () => null,
}));

vi.mock(
  '@/app/routes/platform/infra/health/components/system-health-tab',
  () => ({ SystemHealthTab: () => null }),
);

// eslint-disable-next-line import/first
import SettingsHealthPage from '@/app/routes/platform/infra/health';

describe('SettingsHealthPage queue section', () => {
  it('keeps the last data and says so when a poll fails', async () => {
    getQueueMetrics.mockResolvedValue({
      running: 1,
      queued: 7,
      stuckJobs: [],
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <SettingsHealthPage section="queue" />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('queued').textContent).toBe('7'),
    );
    expect(screen.queryByTestId('refresh-failed-note')).toBeNull();

    getQueueMetrics.mockRejectedValue(new Error('network down'));
    await act(() => queryClient.refetchQueries());

    await waitFor(() =>
      expect(screen.getByTestId('refresh-failed-note').textContent).toContain(
        "Couldn't refresh. Showing data from",
      ),
    );
    expect(screen.getByTestId('queued').textContent).toBe('7');
  });
});
