import { InvitationType, PlatformRole, UserStatus } from '@activepieces/shared';
import { useCallback, useMemo } from 'react';

import {
  membersProject,
  projectMembersHooks,
  userInvitationsHooks,
} from '@/features/members';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { formatUtils } from '@/lib/format-utils';

import { MemberRowData } from './columns';

export function useMemberRows() {
  const {
    projectMembers,
    isLoading: projectMembersIsPending,
    isError: projectMembersFailed,
    refetch: refetchProjectMembers,
  } = projectMembersHooks.useProjectMembers();
  const currentProjectId = membersProject.useProjectId();
  const {
    invitations,
    isLoading: invitationsIsPending,
    isError: invitationsFailed,
    refetch: refetchInvitations,
  } = userInvitationsHooks.useInvitations({ projectId: currentProjectId });
  const {
    data: platformInvitations,
    isLoading: platformInvitationsIsPending,
    isError: platformInvitationsFailed,
    refetch: refetchPlatformInvitations,
  } = userInvitationsHooks.useProjectPlatformInvitations({
    projectId: currentProjectId,
  });
  const {
    data: platformUsersData,
    isLoading: platformUsersIsPending,
    isError: platformUsersFailed,
  } = platformUserHooks.useUsers();

  const onChange = membersProject.useOnChange();
  const refetch = useCallback(() => {
    refetchProjectMembers();
    refetchInvitations();
    refetchPlatformInvitations();
    onChange?.();
  }, [
    refetchProjectMembers,
    refetchInvitations,
    refetchPlatformInvitations,
    onChange,
  ]);

  const combinedData: MemberRowData[] = useMemo(() => {
    const members: MemberRowData[] =
      projectMembers
        ?.filter((member) => member.user.status === UserStatus.ACTIVE)
        .map((member) => ({
          id: member.id,
          type: 'member' as const,
          data: member,
        })) ?? [];

    const pendingInvitations: MemberRowData[] =
      invitations
        ?.filter(
          (invitation) =>
            invitation.projectId === currentProjectId &&
            invitation.type === InvitationType.PROJECT,
        )
        .map((invitation) => ({
          id: invitation.id,
          type: 'invitation' as const,
          data: invitation,
        })) ?? [];

    const pendingPlatformInvitations: MemberRowData[] =
      platformInvitations
        ?.filter((invitation) => invitation.projectId === currentProjectId)
        .map((invitation) => ({
          id: invitation.id,
          type: 'invitation' as const,
          data: invitation,
        })) ?? [];

    const projectMemberEmails = new Set(
      projectMembers?.map((member) => member.user.email.toLowerCase()) ?? [],
    );

    const platformAdminsAndOperators: MemberRowData[] =
      platformUsersData?.data
        ?.filter(
          (user) =>
            user.status === UserStatus.ACTIVE &&
            (user.platformRole === PlatformRole.ADMIN ||
              user.platformRole === PlatformRole.OPERATOR) &&
            !projectMemberEmails.has(user.email.toLowerCase()),
        )
        .map((user) => ({
          id: user.id,
          type: 'platform-admin-operator' as const,
          data: user,
        })) ?? [];

    return [
      ...members,
      ...platformAdminsAndOperators,
      ...pendingInvitations,
      ...pendingPlatformInvitations,
    ];
  }, [
    projectMembers,
    invitations,
    platformInvitations,
    platformUsersData,
    currentProjectId,
  ]);

  return {
    rows: combinedData,
    isLoading:
      projectMembersIsPending ||
      invitationsIsPending ||
      platformInvitationsIsPending ||
      platformUsersIsPending,
    isError:
      projectMembersFailed ||
      invitationsFailed ||
      platformInvitationsFailed ||
      platformUsersFailed,
    refetch,
  };
}

export const memberRowUtils = {
  roleName(row: MemberRowData): string {
    if (row.type === 'member') {
      return row.data.projectRole.name;
    }
    if (row.type === 'platform-admin-operator') {
      return formatUtils.convertEnumToHumanReadable(row.data.platformRole);
    }
    return row.data.projectRole?.name ?? '';
  },
};
