import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invalidateQueries: vi.fn(),
  refetchProjects: vi.fn(() => Promise.reject(new Error('offline'))),
  refetchDestinations: vi.fn(() => Promise.resolve()),
  invalidatePieceCaches: vi.fn(),
}));

vi.mock('@/app/query-client', () => ({
  queryClient: { invalidateQueries: mocks.invalidateQueries },
}));
vi.mock('@/features/pieces', () => ({
  pieceCacheUtils: { invalidatePieceCaches: mocks.invalidatePieceCaches },
}));
vi.mock('@/features/projects', () => ({
  projectCollectionUtils: { refetchProjects: mocks.refetchProjects },
}));
vi.mock(
  '@/app/routes/platform/infra/event-destinations/lib/event-destinations-collection',
  () => ({
    eventDestinationsCollection: {
      utils: { refetch: mocks.refetchDestinations },
    },
  }),
);

import { platformWriteRefresh } from '@/app/routes/chat-with-ai/lib/platform-write-refresh';

function call({ id, path }: { id: string; path: string }) {
  return {
    type: 'tool-input-available',
    toolCallId: id,
    toolName: 'ap_platform_write',
    input: { method: 'POST', path },
  };
}

function output({ id, text = 'HTTP 200\n{}' }: { id: string; text?: string }) {
  return {
    type: 'tool-output-available',
    toolCallId: id,
    output: { content: [{ type: 'text', text }] },
  };
}

function write({ path, text }: { path: string; text?: string }) {
  platformWriteRefresh.onChunks([
    call({ id: 'w', path }),
    output({ id: 'w', text }),
  ]);
}

describe('platformWriteRefresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.invalidateQueries.mockResolvedValue(undefined);
    mocks.invalidatePieceCaches.mockResolvedValue(undefined);
  });

  it('refetches admin data once when a tracked write is done', () => {
    write({ path: '/api/v1/ai-tools/x' });
    platformWriteRefresh.onChunks([output({ id: 'w' })]);
    expect(mocks.invalidateQueries).toHaveBeenCalledTimes(1);
    const { predicate } = mocks.invalidateQueries.mock.calls[0][0];
    expect(predicate({ queryKey: ['ai-tool-configs'] })).toBe(true);
  });

  it.each([
    ['/api/v1/projects/p1', 'worker-groups-v2'],
    ['/api/v1/platform-configurations', 'ai-model-options'],
    ['/api/v1/pieces/x', 'oauth2-apps-configured'],
    ['/api/v1/ai-providers/k1', 'platform-model-tiers'],
    ['/api/v1/platform-configurations', 'ai-provider-config-models'],
    ['/api/v1/global-connections/c1', 'platform-app-connections'],
  ])('%s also refreshes %s', (path, root) => {
    write({ path });
    const { predicate } = mocks.invalidateQueries.mock.calls[0][0];
    expect(predicate({ queryKey: [root] })).toBe(true);
  });

  it('refreshes projects and piece caches for piece-set assignments, even if the refetch fails', () => {
    write({ path: '/api/v1/piece-sets/s1/projects' });
    expect(mocks.refetchProjects).toHaveBeenCalledTimes(1);
    expect(mocks.invalidatePieceCaches).toHaveBeenCalledTimes(1);
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['projects-for-platforms'],
    });
  });

  it('refreshes projects when a piece set is deleted, since its projects move to the default set', () => {
    write({ path: '/api/v1/piece-sets/s1' });
    expect(mocks.refetchProjects).toHaveBeenCalledTimes(1);
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['projects-for-platforms'],
    });
  });

  it('forgets a denied write but keeps an approved one through error and abort', () => {
    platformWriteRefresh.onChunks([
      call({ id: 'h', path: '/api/v1/ai-tools/x' }),
      { type: 'tool-output-denied', toolCallId: 'h' },
      output({ id: 'h' }),
    ]);
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
    platformWriteRefresh.onChunks([
      call({ id: 'i', path: '/api/v1/ai-tools/x' }),
      { type: 'abort' },
      { type: 'error' },
      output({ id: 'i' }),
    ]);
    expect(mocks.invalidateQueries).toHaveBeenCalledTimes(1);
  });
});
