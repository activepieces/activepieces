import { ProjectWithLimits } from '@activepieces/shared';
import { createContext, ReactNode, useContext } from 'react';

import { projectCollectionUtils } from '@/features/projects/stores/project-collection';
import { authenticationSession } from '@/lib/authentication-session';

const MembersProjectContext = createContext<ProjectWithLimits | null>(null);

export function MembersProjectProvider({
  project,
  children,
}: {
  project: ProjectWithLimits;
  children: ReactNode;
}) {
  return (
    <MembersProjectContext.Provider value={project}>
      {children}
    </MembersProjectContext.Provider>
  );
}

export const membersProject = {
  useScoped: () => useContext(MembersProjectContext),
  useProject: () => {
    const scoped = useContext(MembersProjectContext);
    const { project } = projectCollectionUtils.useCurrentProject();
    return scoped ?? project;
  },
  useProjectOrNull: () => {
    const scoped = useContext(MembersProjectContext);
    const { project } = projectCollectionUtils.useCurrentProjectOrNull();
    return scoped ?? project;
  },
  useProjectId: () => {
    const scoped = useContext(MembersProjectContext);
    return scoped?.id ?? authenticationSession.getProjectId();
  },
};
