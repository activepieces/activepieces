import { Permission } from '@activepieces/core-utils';

import { ProjectFilterOption } from '@/components/custom/project-filter';
import { useProjectsAuthorization } from '@/hooks/authorization-hooks';

export function useWritableProjects({
  projects,
  permission,
}: {
  projects: ProjectFilterOption[];
  permission: Permission;
}): ProjectFilterOption[] {
  const { checkAccess } = useProjectsAuthorization(
    projects.map((project) => project.id),
  );
  return projects.filter((project) =>
    checkAccess({ projectId: project.id, permission }),
  );
}
