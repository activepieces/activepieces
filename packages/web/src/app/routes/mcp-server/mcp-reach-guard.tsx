import { ApId, isNil } from '@activepieces/core-utils';
import { ReactNode } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';

import { mcpHooks } from '@/app/components/project-settings/mcp-server/utils/mcp-hooks';
import { projectCollectionUtils } from '@/features/projects';

export function McpReachGuard({ children }: { children: ReactNode }) {
  const { projectId, tab } = useParams();
  const [params] = useSearchParams();
  const { isResolved, reachesMcp, projectIds } = mcpHooks.useMcpReach();
  const { data: projects } = projectCollectionUtils.useAll();

  if (!isResolved) {
    return null;
  }
  if (!reachesMcp) {
    return <Navigate to="/404" replace />;
  }
  const requested = params.get(PROJECT_PARAM);
  const target = resolveProject({
    candidates: [
      ApId.safeParse(requested).success ? requested : null,
      projectId ?? null,
    ],
    reachableProjectIds: projectIds,
    knownProjectIds: projects.map((project) => project.id),
  });
  if (isNil(target)) {
    return <Navigate to="/404" replace />;
  }
  if (target !== projectId || params.has(PROJECT_PARAM)) {
    const rest = new URLSearchParams(params);
    rest.delete(PROJECT_PARAM);
    const search = rest.toString();
    return (
      <Navigate
        to={`/projects/${target}/mcp-server${isNil(tab) ? '' : `/${tab}`}${
          search ? `?${search}` : ''
        }`}
        replace
      />
    );
  }
  return children;
}

function resolveProject({
  candidates,
  reachableProjectIds,
  knownProjectIds,
}: {
  candidates: (string | null)[];
  reachableProjectIds: string[] | null;
  knownProjectIds: string[];
}): string | null {
  const usable = (id: string | null): id is string =>
    !isNil(id) &&
    knownProjectIds.includes(id) &&
    (isNil(reachableProjectIds) || reachableProjectIds.includes(id));
  return candidates.find(usable) ?? reachableProjectIds?.find(usable) ?? null;
}

const PROJECT_PARAM = 'project';
