import { ProjectWithLimits } from '@activepieces/shared';
import { createContext, ReactNode, useContext } from 'react';

import { projectCollectionUtils } from '@/features/projects/stores/project-collection';
import { authenticationSession } from '@/lib/authentication-session';

const MembersProjectContext = createContext<MembersProjectScope | null>(null);

export function MembersProjectProvider({
  project,
  onChange,
  children,
}: MembersProjectScope & { children: ReactNode }) {
  return (
    <MembersProjectContext.Provider value={{ project, onChange }}>
      {children}
    </MembersProjectContext.Provider>
  );
}

export const membersProject = {
  useScoped: () => useContext(MembersProjectContext)?.project ?? null,
  useOnChange: () => useContext(MembersProjectContext)?.onChange ?? null,
  useProject: () => {
    const scoped = useContext(MembersProjectContext)?.project;
    const { project } = projectCollectionUtils.useCurrentProject();
    return scoped ?? project;
  },
  useProjectOrNull: () => {
    const scoped = useContext(MembersProjectContext)?.project;
    const { project } = projectCollectionUtils.useCurrentProjectOrNull();
    return scoped ?? project;
  },
  useProjectId: () => {
    const scoped = useContext(MembersProjectContext)?.project;
    return scoped?.id ?? authenticationSession.getProjectId();
  },
};

type MembersProjectScope = {
  project: ProjectWithLimits;
  onChange: () => void;
};
