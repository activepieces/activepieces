import { assertNotNullOrUndefined } from '@activepieces/core-utils';
import { ProjectMemberWithUser, ApFlagId } from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';

import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { projectMembersApi } from '../api/project-members-api';

import { membersProject } from './members-project';

export const projectMembersHooks = {
  useProjectMembers: () => {
    const { data } = flagsHooks.useFlag<boolean>(ApFlagId.SHOW_PROJECT_MEMBERS);
    const { platform } = platformHooks.useCurrentPlatform();
    const projectId = membersProject.useProjectId();
    const query = useQuery<ProjectMemberWithUser[]>({
      queryKey: ['project-members', projectId],
      queryFn: async () => {
        assertNotNullOrUndefined(projectId, 'Project ID is null');
        const res = await projectMembersApi.list({
          projectId: projectId,
          projectRoleId: undefined,
          cursor: undefined,
          limit: 100,
        });
        return res.data;
      },
      enabled: !!data && platform.plan.projectRolesEnabled,
    });
    return {
      projectMembers: query.data,
      isLoading: query.isLoading,
      isError: query.isError,
      refetch: query.refetch,
    };
  },
};

export const projectMembersMutations = {
  useUpdateMemberRole: ({
    onSuccess,
    onError,
  }: {
    onSuccess: (variables: { memberId: string; role: string }) => void;
    onError: (error: Error) => void;
  }) => {
    return useMutation({
      mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
        projectMembersApi.update(memberId, { role }),
      onSuccess: (_data, variables) => {
        onSuccess(variables);
      },
      onError,
    });
  },
};
