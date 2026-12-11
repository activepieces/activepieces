import { ProjectType, ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import { useCallback, useMemo } from 'react';

import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { getProjectName } from '@/features/projects';
import { userHooks } from '@/hooks/user-hooks';

export function useSpaceName() {
  const { data: currentUser } = userHooks.useCurrentUser();
  const { data: users } = platformUserHooks.useUsers();
  const owners = useMemo(
    () => new Map((users?.data ?? []).map((user) => [user.id, user])),
    [users],
  );
  return useCallback(
    (project: ProjectWithLimits): string => {
      if (project.type !== ProjectType.PERSONAL) {
        return getProjectName(project);
      }
      if (project.ownerId === currentUser?.id) {
        return t('Your work');
      }
      const owner = owners.get(project.ownerId);
      const name = owner
        ? `${owner.firstName} ${owner.lastName}`.trim() || owner.email
        : null;
      return name ? t("{name}'s work", { name }) : getProjectName(project);
    },
    [currentUser?.id, owners],
  );
}
