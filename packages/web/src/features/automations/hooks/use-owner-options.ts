import { useQueries } from '@tanstack/react-query';
import React from 'react';

import { UserAvatar } from '@/components/custom/user-avatar';
import {
  MemberListFooter,
  memberListOverride,
} from '@/features/members/components/member-list-footer';
import { projectMembersHooks } from '@/features/members/hooks/project-members-hooks';
import { userByIdQuery, userHooks } from '@/hooks/user-hooks';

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
  const picker = projectMembersHooks.useMemberPicker();
  const { data: currentUser } = userHooks.useCurrentUser();
  const memberUsers: OwnerUser[] = picker.members
    .filter((member) => member.userId !== currentUser?.id)
    .map((member) => ({ ...member.user, id: member.userId }));
  const loadedUsers = [...(currentUser ? [currentUser] : []), ...memberUsers];
  const missingIds = selectedOwnerIds.filter(
    (id) => !loadedUsers.some((user) => user.id === id),
  );
  const fetchedUsers = useQueries({
    queries: missingIds.map((id) => userByIdQuery(id)),
  }).flatMap((query) => (query.data ? [query.data] : []));
  const knownUsers = [...loadedUsers, ...fetchedUsers];

  const loweredSearch = picker.search.trim().toLowerCase();
  const showCurrentUser =
    currentUser &&
    `${currentUser.firstName} ${currentUser.lastName} ${currentUser.email}`
      .toLowerCase()
      .includes(loweredSearch);
  const selectedOptions = selectedOwnerIds.flatMap((id) => {
    const user = knownUsers.find((known) => known.id === id);
    return user ? [ownerOption(user)] : [];
  });
  const pinnedOptions = [
    ...(loweredSearch ? [] : selectedOptions),
    ...(showCurrentUser ? [ownerOption(currentUser)] : []),
  ].filter(
    (option, index, all) =>
      all.findIndex((other) => other.value === option.value) === index,
  );

  return {
    options: memberUsers.map(ownerOption),
    serverSearch: {
      onSearchChange: picker.setSearch,
      selectedOptions,
      pinnedOptions,
      listOverride: memberListOverride(picker),
      listFooter: React.createElement(MemberListFooter, { picker }),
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
