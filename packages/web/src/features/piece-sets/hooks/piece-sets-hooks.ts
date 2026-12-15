import { ErrorCode } from '@activepieces/core-utils';
import {
  CreatePieceSetRequestBody,
  isNil,
  PieceSelectionMode,
  PieceSet,
  pieceSetConfigUtil,
  ProjectWithLimits,
  ProjectWithLimitsWithPlatform,
  RequiredActionsMode,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';
import {
  MutationMeta,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';

import { internalErrorToast } from '@/components/ui/sonner';
import { pieceCacheUtils } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { api } from '@/lib/api';
import { runEach } from '@/lib/run-each';

import { pieceSetsApi } from '../api/piece-sets-api';

export const pieceSetKeys = {
  all: ['piece-sets'] as const,
  page: ({ cursor, limit, name }: PieceSetsPageParams) =>
    [
      'piece-sets',
      'page',
      cursor ?? null,
      limit ?? null,
      name ?? null,
    ] as const,
  allPages: ['piece-sets', 'all'] as const,
  default: ['piece-sets', 'default'] as const,
  one: (id: string) => ['piece-sets', id] as const,
  project: (projectId: string) => ['piece-sets', 'project', projectId] as const,
  update: ['piece-sets', 'update'] as const,
};

export const pieceSetQueryOptions = {
  project: (projectId: string) => ({
    queryKey: pieceSetKeys.project(projectId),
    queryFn: () => pieceSetsApi.getForProject(projectId),
  }),
};

function usePieceSets({ cursor, limit, name }: PieceSetsPageParams = {}) {
  const { platform } = platformHooks.useCurrentPlatform();
  const isPlatformAdmin = useIsPlatformAdmin();
  return useQuery({
    queryKey: pieceSetKeys.page({ cursor, limit, name }),
    queryFn: () => pieceSetsApi.list({ cursor, limit, name }),
    enabled: platform.plan.managePiecesEnabled && isPlatformAdmin,
  });
}

function useAllPieceSets() {
  const { platform } = platformHooks.useCurrentPlatform();
  const isPlatformAdmin = useIsPlatformAdmin();
  return useQuery({
    queryKey: pieceSetKeys.allPages,
    queryFn: () => listAllPieceSets({ cursor: undefined, collected: [] }),
    enabled: platform.plan.managePiecesEnabled && isPlatformAdmin,
  });
}

export const pieceSetQueries = {
  usePieceSets,
  useAllPieceSets,
  usePlatformProjects: () => {
    const { platform } = platformHooks.useCurrentPlatform();
    const query = useQuery<ProjectWithLimitsWithPlatform[], Error>({
      queryKey: ['projects-for-platforms'],
      queryFn: () => api.get<ProjectWithLimitsWithPlatform[]>('/v1/platforms'),
      enabled: platform.plan.managePiecesEnabled,
    });
    const projects = useMemo<ProjectWithLimits[]>(
      () =>
        query.data?.find((entry) => entry.platformId === platform.id)
          ?.projects ?? [],
      [query.data, platform.id],
    );
    return { ...query, projects };
  },
  useDefaultPieceSet: () => {
    const { platform } = platformHooks.useCurrentPlatform();
    const isPlatformAdmin = useIsPlatformAdmin();
    return useQuery({
      queryKey: pieceSetKeys.default,
      queryFn: () => pieceSetsApi.getDefault(),
      enabled: platform.plan.managePiecesEnabled && isPlatformAdmin,
    });
  },
  usePieceSet: (id: string) => {
    const { platform } = platformHooks.useCurrentPlatform();
    const isPlatformAdmin = useIsPlatformAdmin();
    const query = useQuery({
      queryKey: pieceSetKeys.one(id),
      queryFn: () => pieceSetsApi.get(id),
      enabled: platform.plan.managePiecesEnabled && isPlatformAdmin && !!id,
      retry: (failureCount, error) =>
        !api.isApError(error, ErrorCode.ENTITY_NOT_FOUND) && failureCount < 3,
    });
    const pendingUpdates = useMutationState({
      filters: { mutationKey: pieceSetKeys.update, status: 'pending' },
      select: (mutation) =>
        UpdatePieceSetVariables.safeParse(mutation.state.variables),
    });
    const pendingRequests = pendingUpdates.flatMap((parsed) =>
      parsed.success && parsed.data.id === id ? [parsed.data.request] : [],
    );
    const data = query.data
      ? applyPendingRequests({ pieceSet: query.data, pendingRequests })
      : undefined;
    return { ...query, data };
  },
  useProjectPieceSet: (projectId: string | null) => {
    const { platform } = platformHooks.useCurrentPlatform();
    return useQuery({
      ...pieceSetQueryOptions.project(projectId ?? ''),
      enabled: platform.plan.managePiecesEnabled && !!projectId,
    });
  },
};

export const pieceSetMutations = {
  useCreatePieceSet: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: CreatePieceSetRequestBody) =>
        pieceSetsApi.create(request),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
      },
      meta: {
        errorTitle: t("Couldn't create piece set"),
        success: (_: unknown, created: PieceSet) => ({
          verb: 'created',
          name: created.name,
        }),
      },
    });
  },
  useUpdatePieceSet: ({ meta }: { meta?: MutationMeta } = {}) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationKey: pieceSetKeys.update,
      scope: { id: 'piece-set-update' },
      mutationFn: ({
        id,
        request,
      }: {
        id: string;
        request: UpdatePieceSetRequestBody;
      }) => pieceSetsApi.update(id, request),
      onSuccess: async (_, { id }) => {
        pieceCacheUtils.invalidatePieceCaches(queryClient);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: pieceSetKeys.all }),
          queryClient.invalidateQueries({ queryKey: pieceSetKeys.one(id) }),
        ]);
      },
      meta: {
        errorTitle: t("Couldn't save changes"),
        success: (_: unknown, updated: PieceSet) => ({
          verb: 'updated',
          name: updated.name,
        }),
        ...meta,
      },
      onError: (error, { request }) => {
        if (meta?.inlineError) {
          return;
        }
        if (!isNil(request.key) && api.isApError(error, ErrorCode.VALIDATION)) {
          toast.error(t('Piece set key already used'));
          return;
        }
        internalErrorToast({ error, title: t("Couldn't save changes") });
      },
    });
  },
  useDeletePieceSet: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id }: PieceSetRef) => pieceSetsApi.delete(id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
        queryClient.invalidateQueries({ queryKey: ['projects-for-platforms'] });
        pieceCacheUtils.invalidatePieceCaches(queryClient);
        projectCollectionUtils.refetchProjects();
      },
      meta: {
        inlineError: true,
        success: ({ name }: PieceSetRef) => ({ verb: 'deleted', name }),
      },
    });
  },
  useDuplicatePieceSet: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) =>
        pieceSetsApi.duplicate(id, { name }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
      },
      meta: {
        errorTitle: t("Couldn't duplicate piece set"),
        success: (_: unknown, created: PieceSet) => ({
          verb: 'created',
          name: created.name,
        }),
      },
    });
  },
  useSaveProjects: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, added, removed }: SaveProjectsParams) =>
        runEach(
          [
            ...(added.length > 0 ? [{ projectIds: added, assign: true }] : []),
            ...removed.map((projectId) => ({
              projectIds: [projectId],
              assign: false,
            })),
          ],
          ({ projectIds, assign }) =>
            assign
              ? pieceSetsApi.assignProjects(id, { projectIds })
              : pieceSetsApi.removeProject(id, projectIds[0]),
        ),
      onSettled: (_, __, { id }) => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.one(id) });
        queryClient.invalidateQueries({ queryKey: ['projects-for-platforms'] });
        pieceCacheUtils.invalidatePieceCaches(queryClient);
        projectCollectionUtils.refetchProjects();
      },
      meta: { errorTitle: t("Couldn't save changes") },
    });
  },
};

export const pieceSetUtils = {
  isProjectInSet: ({
    pieceSet,
    project,
  }: {
    pieceSet: PieceSet;
    project: ProjectWithLimits;
  }) => {
    if (pieceSet.isDefault) {
      return isNil(project.pieceSetId) || project.pieceSetId === pieceSet.id;
    }
    return project.pieceSetId === pieceSet.id;
  },
  piecesSummary: (pieceSet: PieceSet): string => {
    const { mode, exceptions } = pieceSet.config.pieces;
    const count = exceptions.length;
    if (mode === PieceSelectionMode.INCLUDE_ALL) {
      return count === 0
        ? t('All pieces')
        : t('All except {count, plural, one {# piece} other {# pieces}}', {
            count,
          });
    }
    return count === 0
      ? t('No pieces')
      : t('Only {count, plural, one {# piece} other {# pieces}}', { count });
  },
  requiredActionsCount: (pieceSet: PieceSet): number =>
    Object.values(pieceSet.config.requiredActions.actions).reduce(
      (total, actions) => total + actions.length,
      0,
    ),
  requiredActionsSummary: (pieceSet: PieceSet): string | null => {
    const count = pieceSetUtils.requiredActionsCount(pieceSet);
    if (count === 0) {
      return null;
    }
    if (
      count > 1 &&
      pieceSet.config.requiredActions.mode === RequiredActionsMode.ANY
    ) {
      return t('1 of {count} actions', { count });
    }
    return t('{count, plural, one {# action} other {# actions}}', { count });
  },
  showsDefaultBadge: (pieceSet: Pick<PieceSet, 'isDefault' | 'name'>) =>
    pieceSet.isDefault && pieceSet.name.trim().toLowerCase() !== 'default',
  summarizeProjectNames: (names: string[]): string => {
    if (names.length === 0) {
      return t('No projects yet');
    }
    const shown = names.slice(0, 3).join(', ');
    const rest = names.length - 3;
    return rest > 0
      ? t('{names} +{count}', { names: shown, count: rest })
      : shown;
  },
  saveProjectsFailure: ({
    failedIds,
    total,
    reason,
    projects,
  }: {
    failedIds: string[];
    total: number;
    reason: string | undefined;
    projects: ProjectWithLimits[];
  }): SaveProjectsFailure => {
    const onlyFailed =
      failedIds.length === 1
        ? projects.find((project) => project.id === failedIds[0])
        : undefined;
    if (onlyFailed) {
      return {
        title: t("Couldn't update {project}", {
          project: onlyFailed.displayName,
        }),
        reason,
      };
    }
    if (failedIds.length === total) {
      return { title: t("Couldn't update projects"), reason };
    }
    return {
      title: t("Couldn't update {failed} of {total} projects", {
        failed: failedIds.length,
        total,
      }),
      reason,
    };
  },
};

async function listAllPieceSets({
  cursor,
  collected,
}: {
  cursor: string | undefined;
  collected: PieceSet[];
}): Promise<PieceSet[]> {
  const page = await pieceSetsApi.list({ cursor, limit: 100 });
  const all = [...collected, ...page.data];
  return page.next
    ? listAllPieceSets({ cursor: page.next, collected: all })
    : all;
}

function applyPendingRequests({
  pieceSet,
  pendingRequests,
}: {
  pieceSet: PieceSet;
  pendingRequests: UpdatePieceSetRequestBody[];
}): PieceSet {
  return pendingRequests.reduce<PieceSet>(
    (current, request) => ({
      ...current,
      name: request.name ?? current.name,
      config: pieceSetConfigUtil.applyUpdate({
        current: current.config,
        request,
      }),
    }),
    pieceSet,
  );
}

const UpdatePieceSetVariables = z.object({
  id: z.string(),
  request: UpdatePieceSetRequestBody,
});

type PieceSetRef = { id: string; name: string };

type PieceSetsPageParams = {
  cursor?: string;
  limit?: number;
  name?: string;
};

type SaveProjectsParams = {
  id: string;
  added: string[];
  removed: string[];
};

export type SaveProjectsFailure = {
  title: string;
  reason: string | undefined;
};
