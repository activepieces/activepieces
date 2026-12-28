// @vitest-environment jsdom
import { Permission } from '@activepieces/core-utils';
import { PlatformRole } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useProjectsAuthorization } from '@/hooks/authorization-hooks';

const state = vi.hoisted(() => ({
  platformRole: 'MEMBER' as string,
  getCurrentProjectRole: vi.fn(),
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: 'ee' }) },
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { plan: { projectRolesEnabled: true } },
    }),
  },
}));

vi.mock('@/hooks/user-hooks', () => ({
  userHooks: { getCurrentUserPlatformRole: () => state.platformRole },
}));

vi.mock('@/api/authentication-api', () => ({
  authenticationApi: { getCurrentProjectRole: state.getCurrentProjectRole },
}));

describe('useProjectsAuthorization', () => {
  beforeEach(() => {
    state.getCurrentProjectRole.mockReset();
    state.getCurrentProjectRole.mockImplementation(
      ({ projectId }: { projectId: string }) =>
        Promise.resolve({
          permissions:
            projectId === 'viewer-project'
              ? [Permission.READ_FLOW]
              : [Permission.READ_FLOW, Permission.WRITE_FLOW],
        }),
    );
  });

  it.each([PlatformRole.ADMIN, PlatformRole.OPERATOR])(
    'asks for no project roles for a platform %s and lets them edit',
    async (platformRole) => {
      state.platformRole = platformRole;
      const { result } = renderProjectsAuthorization([
        'editor-project',
        'viewer-project',
      ]);

      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(state.getCurrentProjectRole).not.toHaveBeenCalled();
      expect(
        result.current.checkAccess({
          projectId: 'viewer-project',
          permission: Permission.WRITE_FLOW,
        }),
      ).toBe(true);
    },
  );

  it("uses each project's role for a platform member", async () => {
    state.platformRole = PlatformRole.MEMBER;
    const { result } = renderProjectsAuthorization([
      'editor-project',
      'viewer-project',
    ]);

    await waitFor(() =>
      expect(
        result.current.checkAccess({
          projectId: 'viewer-project',
          permission: Permission.WRITE_FLOW,
        }),
      ).toBe(false),
    );
    expect(state.getCurrentProjectRole).toHaveBeenCalledTimes(2);
    expect(
      result.current.checkAccess({
        projectId: 'editor-project',
        permission: Permission.WRITE_FLOW,
      }),
    ).toBe(true);
  });
});

function renderProjectsAuthorization(projectIds: string[]) {
  const queryClient = new QueryClient();
  return renderHook(() => useProjectsAuthorization(projectIds), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}
