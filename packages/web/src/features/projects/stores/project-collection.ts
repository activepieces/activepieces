import { isNil, omit, SeekPage } from '@activepieces/core-utils';
import {
  CreatePlatformProjectRequest,
  ListProjectRequestForPlatformQueryParams,
  UpdateProjectPlatformRequest,
  ProjectType,
  ProjectWithLimits,
  ProjectWithLimitsWithPlatform,
} from '@activepieces/shared';
import { queryCollectionOptions } from '@tanstack/query-db-collection';
import {
  and,
  createCollection,
  eq,
  like,
  or,
  useLiveSuspenseQuery,
} from '@tanstack/react-db';
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { HttpStatusCode } from 'axios';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

const collectionQueryClient = new QueryClient();

export const projectCollection = createCollection<ProjectWithLimits, string>(
  queryCollectionOptions({
    queryKey: ['projects'],
    queryClient: collectionQueryClient,
    queryFn: async () => {
      const request: ListProjectRequestForPlatformQueryParams = {
        cursor: undefined,
        limit: 30000,
      };
      const response = await api.get<SeekPage<ProjectWithLimits>>(
        '/v1/projects',
        request,
      );
      return response.data;
    },
    getKey: (item) => item.id,
    onUpdate: async ({ transaction }) => {
      for (const { original, modified } of transaction.mutations) {
        const request: UpdateProjectPlatformRequest = {
          ...omit(modified, ['isDefault']),
          displayName:
            modified.displayName === original.displayName
              ? undefined
              : modified.displayName,
          metadata: modified.metadata ?? undefined,
          externalId: modified.externalId?.trim() || undefined,
        };
        await api.post<ProjectWithLimits>(
          `/v1/projects/${original.id}`,
          request,
        );
      }
    },
    onInsert: async ({ transaction }) => {
      for (const { modified } of transaction.mutations) {
        await api.post<ProjectWithLimits>('/v1/projects', modified);
      }
    },
    onDelete: async ({ transaction }) => {
      for (const { original } of transaction.mutations) {
        await api.delete<void>(`/v1/projects/${original.id}`);
      }
      return { refetch: false };
    },
  }),
);

let authoritativeProjectsGeneration = 0;

function isNotFoundError(error: unknown): boolean {
  return (
    api.isError(error) && error.response?.status === HttpStatusCode.NotFound
  );
}

export const projectCollectionUtils = {
  syncFromServer: (project: ProjectWithLimits) => {
    if (projectCollection.isReady()) {
      projectCollection.utils.writeUpdate(project);
    }
  },
  setWorkerGroup: ({
    projectIds,
    workerGroupId,
  }: {
    projectIds: string[];
    workerGroupId: string | null;
  }) => {
    if (!projectCollection.isReady()) return;
    const rows = projectIds
      .filter((id) => projectCollection.has(id))
      .map((id) => ({ id, workerGroupId }));
    if (rows.length > 0) projectCollection.utils.writeUpdate(rows);
  },
  useCreateProject: (
    onSuccess: (project: ProjectWithLimits) => void,
    onError: (error: Error) => void,
  ) => {
    return useMutation({
      mutationFn: (request: CreatePlatformProjectRequest) =>
        api.post<ProjectWithLimits>('/v1/projects', request),
      onSuccess: async (data) => {
        await projectCollection.preload();
        projectCollection.utils.writeInsert(data);
        onSuccess(data);
      },
      onError: (error) => {
        onError(error);
      },
    });
  },
  useUpdateProject: (onSuccess: () => void) => {
    return useMutation({
      mutationFn: ({
        projectId,
        request,
      }: {
        projectId: string;
        request: UpdateProjectPlatformRequest;
      }) => api.post<ProjectWithLimits>(`/v1/projects/${projectId}`, request),
      onSuccess: async (data) => {
        await projectCollection.preload();
        projectCollection.utils.writeUpdate(data);
        onSuccess();
      },
      meta: { inlineError: true },
    });
  },
  useSetDefaultProjects: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async ({ add, remove }: SetDefaultProjectsRequest) => {
        const results = await Promise.allSettled([
          ...add.map((projectId) =>
            api.post(`/v1/projects/${projectId}`, { isDefault: true }),
          ),
          ...remove.map((projectId) =>
            api.post(`/v1/projects/${projectId}`, { isDefault: false }),
          ),
        ]);
        await queryClient.invalidateQueries({ queryKey: ['platform'] });
        const failure = results.find((result) => result.status === 'rejected');
        if (failure?.status === 'rejected') {
          throw failure.reason;
        }
      },
      onError: () => undefined,
    });
  },
  update: (projectId: string, request: UpdateProjectPlatformRequest) => {
    return projectCollection.update(projectId, (draft) => {
      Object.assign(
        draft,
        Object.fromEntries(
          Object.entries(request).filter(([_, value]) => value !== undefined),
        ),
      );
    });
  },
  delete: async (projects: ProjectWithLimits[]) => {
    const failures: ProjectDeleteFailure[] = [];
    const deletedIds: string[] = [];
    for (const project of projects) {
      if (!projectCollection.has(project.id)) continue;
      try {
        await projectCollection.delete(project.id, { optimistic: false })
          .isPersisted.promise;
        deletedIds.push(project.id);
      } catch (error) {
        if (isNotFoundError(error)) {
          deletedIds.push(project.id);
        } else {
          failures.push({ project, error });
        }
      }
    }
    const idsStillListed = deletedIds.filter((id) => projectCollection.has(id));
    if (idsStillListed.length > 0) {
      projectCollection.utils.writeDelete(idsStillListed);
    }
    await projectCollectionUtils.refetchProjects().catch(() => undefined);
    return failures;
  },
  refetchProjects: () => {
    authoritativeProjectsGeneration += 1;
    return projectCollection.utils.refetch();
  },
  markFlowActivity: ({
    projectId,
    lastFlowUpdated,
  }: {
    projectId: string;
    lastFlowUpdated: string;
  }) => {
    const generation = authoritativeProjectsGeneration;
    const write = () => {
      if (generation !== authoritativeProjectsGeneration) {
        return;
      }
      const project = projectCollection.get(projectId);
      if (isNil(project)) {
        return;
      }
      const current = project.analytics.lastFlowUpdated;
      const isNewer =
        isNil(current) ||
        new Date(lastFlowUpdated).getTime() > new Date(current).getTime();
      if (!isNewer) {
        return;
      }
      projectCollection.utils.writeUpdate({
        ...project,
        analytics: {
          ...project.analytics,
          lastFlowUpdated,
        },
      });
    };
    requestAnimationFrame(() => requestAnimationFrame(write));
  },
  setCurrentProject: (projectId: string, pathName?: string) => {
    authenticationSession.switchToProject(projectId);
    if (pathName) {
      const pathNameWithNewProjectId = pathName.replace(
        /\/projects\/\w+/,
        `/projects/${projectId}`,
      );
      window.location.href = pathNameWithNewProjectId;
    }
  },
  useCurrentProject: () => {
    const projectId = authenticationSession.getProjectId();
    const { data } = useLiveSuspenseQuery(
      (q) =>
        q
          .from({ project: projectCollection })
          .where(({ project }) => eq(project.id, projectId))
          .select(({ project }) => ({ ...project }))
          .findOne(),
      [projectId],
    );
    return {
      project: data!,
    };
  },
  useCurrentProjectOrNull: () => {
    const projectId = authenticationSession.getProjectId();
    const { data } = useLiveSuspenseQuery(
      (q) =>
        q
          .from({ project: projectCollection })
          .where(({ project }) => eq(project.id, projectId))
          .select(({ project }) => ({ ...project }))
          .findOne(),
      [projectId],
    );
    return {
      project: data ?? null,
    };
  },
  useAll: () => {
    const currentUserId = authenticationSession.getCurrentUserId();
    return useLiveSuspenseQuery(
      (q) =>
        q
          .from({ project: projectCollection })
          .where(({ project }) =>
            or(
              eq(project.type, ProjectType.TEAM),
              and(
                eq(project.type, ProjectType.PERSONAL),
                eq(project.ownerId, currentUserId),
              ),
            ),
          )
          .orderBy(({ project }) => project.type, 'asc')
          .orderBy(({ project }) => project.created, 'asc')
          .select(({ project }) => ({ ...project })),
      [currentUserId],
    );
  },
  useAllPlatformProjects: (filters?: {
    displayName?: string;
    type?: ProjectType[];
  }) => {
    return useLiveSuspenseQuery(
      (q) => {
        let query = q.from({ project: projectCollection });

        if (filters?.displayName) {
          query = query.where(({ project }) =>
            like(project.displayName, `%${filters.displayName}%`),
          );
        }

        if (filters?.type && filters.type.length > 0) {
          query = query.where(({ project }) => {
            const types = filters.type!;
            if (types.length === 1) {
              return eq(project.type, types[0]);
            }
            const conditions = types.map((t) => eq(project.type, t)) as [
              any,
              any,
              ...any[],
            ];
            return or(...conditions);
          });
        }

        return query
          .orderBy(({ project }) => project.type, 'asc')
          .orderBy(({ project }) => project.created, 'asc')
          .select(({ project }) => ({ ...project }));
      },
      [filters?.displayName, filters?.type?.join(',')],
    );
  },
  useHasAccessToProject: (projectId: string) => {
    const { data } = useLiveSuspenseQuery((q) =>
      q
        .from({ project: projectCollection })
        .where(({ project }) => eq(project.id, projectId))
        .select(({ project }) => ({ ...project }))
        .findOne(),
    );
    return !isNil(data);
  },
};

export const getProjectName = (
  project: Pick<ProjectWithLimits, 'type' | 'displayName'>,
): string => {
  return project.type === ProjectType.PERSONAL
    ? 'Personal Project'
    : project.displayName;
};
export const projectHooks = {
  useProjectsForPlatforms: () => {
    return useQuery<ProjectWithLimitsWithPlatform[], Error>({
      queryKey: ['projects-for-platforms'],
      queryFn: async () => {
        return api.get<ProjectWithLimitsWithPlatform[]>('/v1/platforms');
      },
    });
  },
  useReloadPageIfProjectIdChanged: (projectId: string) => {
    const { embedState } = useEmbedding();
    const location = useLocation();
    useEffect(() => {
      const handleVisibilityChange = () => {
        const currentProjectId = authenticationSession.getProjectId();
        const isTemplateRoute = location.pathname.startsWith('/templates');
        if (
          currentProjectId !== projectId &&
          document.visibilityState === 'visible' &&
          !embedState.isEmbedded &&
          !isTemplateRoute
        ) {
          window.location.reload();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        document.removeEventListener(
          'visibilitychange',
          handleVisibilityChange,
        );
      };
    }, [projectId, embedState.isEmbedded, location.pathname]);
  },
};

export type ProjectDeleteFailure = {
  project: ProjectWithLimits;
  error: unknown;
};

type SetDefaultProjectsRequest = {
  add: string[];
  remove: string[];
};
