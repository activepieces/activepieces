// @vitest-environment jsdom
import { Permission } from '@activepieces/core-utils';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useWritableProjects } from '@/features/all-items/hooks/use-writable-projects';

vi.mock('@/hooks/authorization-hooks', () => ({
  useProjectsAuthorization: () => ({
    checkAccess: ({
      projectId,
      permission,
    }: {
      projectId: string;
      permission: Permission;
    }) => permission === Permission.WRITE_FLOW && projectId !== 'viewer',
  }),
}));

describe('useWritableProjects', () => {
  it('keeps only the projects where the role grants the write permission', () => {
    const { result } = renderHook(() =>
      useWritableProjects({
        projects: [
          { id: 'editor', name: 'Editor project' },
          { id: 'viewer', name: 'Viewer project' },
        ],
        permission: Permission.WRITE_FLOW,
      }),
    );

    expect(result.current).toEqual([{ id: 'editor', name: 'Editor project' }]);
  });

  it('returns nothing when no project grants the permission', () => {
    const { result } = renderHook(() =>
      useWritableProjects({
        projects: [{ id: 'editor', name: 'Editor project' }],
        permission: Permission.WRITE_TABLE,
      }),
    );

    expect(result.current).toEqual([]);
  });
});
