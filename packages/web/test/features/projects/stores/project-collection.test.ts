// @vitest-environment jsdom
import { ProjectWithLimits } from '@activepieces/shared';
import { AxiosError, AxiosResponse } from 'axios';
import { describe, expect, it, vi } from 'vitest';

import {
  projectCollection,
  projectCollectionUtils,
} from '@/features/projects/stores/project-collection';
import { api } from '@/lib/api';

vi.mock('@/lib/api', async () => {
  const { isAxiosError } = await import('axios');
  return {
    API_BASE_URL: 'http://localhost',
    api: {
      get: vi.fn(),
      delete: vi.fn(),
      isError: (error: unknown) => isAxiosError(error),
    },
  };
});

function makeProject(id: string): ProjectWithLimits {
  return { id, displayName: `Project ${id}` } as ProjectWithLimits;
}

function httpError(status: number): AxiosError {
  return new AxiosError('request failed', String(status), undefined, null, {
    status,
  } as AxiosResponse);
}

describe('projectCollectionUtils.delete', () => {
  it('reports failed projects, skips ones already gone, treats 404 as deleted, and refetches', async () => {
    const [kept, failing, gone] = ['p1', 'p2', 'p3'].map(makeProject);
    const missing = makeProject('p4');
    vi.mocked(api.get).mockResolvedValue({
      data: [kept, failing, gone],
      next: null,
      previous: null,
    });
    await projectCollection.preload();

    vi.mocked(api.delete).mockImplementation(async (url: string) => {
      if (url.endsWith('/p2')) throw httpError(409);
      if (url.endsWith('/p3')) throw httpError(404);
      return undefined;
    });
    vi.mocked(api.get).mockResolvedValue({
      data: [failing],
      next: null,
      previous: null,
    });
    const getCallsBefore = vi.mocked(api.get).mock.calls.length;

    const failures = await projectCollectionUtils.delete([
      kept,
      failing,
      gone,
      missing,
    ]);

    expect(failures.map(({ project }) => project.id)).toEqual(['p2']);
    expect(vi.mocked(api.get).mock.calls.length).toBe(getCallsBefore + 1);
    expect(projectCollection.has('p1')).toBe(false);
    expect(projectCollection.has('p2')).toBe(true);
    expect(projectCollection.has('p3')).toBe(false);
  });
});
