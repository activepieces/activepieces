import { isNil, Permission } from '@activepieces/core-utils';
import { ApEdition, ApFlagId, PlatformRole } from '@activepieces/shared';
import { useQueries, useQuery } from '@tanstack/react-query';

import { authenticationApi } from '@/api/authentication-api';
import { platformApi } from '@/api/platforms-api';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';

export const useAuthorization = (projectId?: string) => {
  const { data: edition } = flagsHooks.useFlag(ApFlagId.EDITION);

  const platformId = authenticationSession.getPlatformId();
  const scopedProjectId = projectId ?? authenticationSession.getProjectId();
  const { data: projectRole, isLoading } = useQuery({
    queryKey: ['project-role', scopedProjectId],
    queryFn: async () => {
      const platform = await platformApi.getCurrentPlatform();
      if (platform.plan.projectRolesEnabled) {
        const projectRole = await authenticationApi.getCurrentProjectRole({
          projectId: scopedProjectId ?? '',
        });
        return projectRole;
      }
      return null;
    },
    retry: false,
    enabled:
      !isNil(edition) && edition !== ApEdition.COMMUNITY && !isNil(platformId),
  });

  const checkAccess = (permission: Permission) => {
    if (isLoading || edition === ApEdition.COMMUNITY) {
      return true;
    }

    return projectRole?.permissions?.includes(permission) ?? true;
  };

  return { checkAccess, isFetchingProjectRole: isLoading };
};

export const useProjectsAuthorization = (projectIds: string[]) => {
  const { data: edition } = flagsHooks.useFlag(ApFlagId.EDITION);
  const { platform } = platformHooks.useCurrentPlatform();
  const isPrivileged = useIsPlatformPrivileged();
  const rolesApply =
    !isNil(edition) &&
    edition !== ApEdition.COMMUNITY &&
    platform.plan.projectRolesEnabled &&
    !isPrivileged;
  const roles = useQueries({
    queries: projectIds.map((projectId) => ({
      queryKey: ['project-role', projectId],
      queryFn: () => authenticationApi.getCurrentProjectRole({ projectId }),
      retry: false,
      enabled: rolesApply,
    })),
  });

  const checkAccess = ({
    projectId,
    permission,
  }: {
    projectId: string;
    permission: Permission;
  }) => {
    if (!rolesApply) {
      return true;
    }
    const role = roles[projectIds.indexOf(projectId)];
    if (isNil(role) || role.isLoading) {
      return true;
    }
    return role.data?.permissions?.includes(permission) ?? true;
  };

  return { checkAccess };
};

export const useIsPlatformAdmin = () => {
  const platformRole = userHooks.getCurrentUserPlatformRole();
  return platformRole === PlatformRole.ADMIN;
};

export const useIsPlatformPrivileged = () => {
  const platformRole = userHooks.getCurrentUserPlatformRole();
  return (
    platformRole === PlatformRole.ADMIN ||
    platformRole === PlatformRole.OPERATOR
  );
};
