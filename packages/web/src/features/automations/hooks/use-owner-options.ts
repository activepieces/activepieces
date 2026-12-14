import { useQueries } from '@tanstack/react-query';
import React from 'react';

import { userApi } from '@/api/user-api';
import { UserAvatar } from '@/components/custom/user-avatar';
import { MemberListFooter } from '@/features/members/components/member-list-footer';
import { projectMembersHooks } from '@/features/members/hooks/project-members-hooks';
import { userHooks } from '@/hooks/user-hooks';

function ownerOption(user: OwnerUser) {
  const name = `${user.firstName} ${user.lastName}`;
  return {
    value: user.id,
    label: name,
    icon: React.createElement(UserAvatar, {
      name,
      email: user.email,
      imageUrl: user.imageUrl,
      size: 20,
      disableTooltip: true,
    }),
  };
}

export function useOwnerOptions({
  selectedOwnerIds,
}: {
  selectedOwnerIds: string[];
}) {
  const { members, search, setSearch, isLoadingMore, sentinelRef } =
    projectMembersHooks.useMemberPicker();
  const { data: currentUser } = userHooks.useCurrentUser();
  const selectedUsers = useQueries({
    queries: selectedOwnerIds.map((id) => ({
      queryKey: ['user', id],
      queryFn: () => userApi.getUserById(id),
      staleTime: Infinity,
    })),
  });

  const loweredSearch = search.trim().toLowerCase();
  const showCurrentUser =
    currentUser &&
    `${currentUser.firstName} ${currentUser.lastName} ${currentUser.email}`
      .toLowerCase()
      .includes(loweredSearch);
  const users: OwnerUser[] = [
    ...(showCurrentUser ? [currentUser] : []),
    ...members
      .filter((member) => member.userId !== currentUser?.id)
      .map((member) => ({ ...member.user, id: member.userId })),
  ];

  return {
    options: users.map(ownerOption),
    serverSearch: {
      onSearchChange: setSearch,
      selectedOptions: selectedUsers.flatMap((query) =>
        query.data ? [ownerOption(query.data)] : [],
      ),
      listFooter: React.createElement(MemberListFooter, {
        sentinelRef,
        isLoadingMore,
      }),
    },
  };
}

type OwnerUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  imageUrl?: string | null;
};
