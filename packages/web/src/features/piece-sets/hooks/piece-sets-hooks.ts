import {
  CreatePieceSetRequestBody,
  PieceSet,
  pieceSetConfigUtil,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { z } from 'zod';

import { pieceCacheUtils } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';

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

export const pieceSetQueries = {
  usePieceSets: ({ cursor, limit, name }: PieceSetsPageParams = {}) => {
    const { platform } = platformHooks.useCurrentPlatform();
    return useQuery({
      queryKey: pieceSetKeys.page({ cursor, limit, name }),
      queryFn: () => pieceSetsApi.list({ cursor, limit, name }),
      enabled: platform.plan.managePiecesEnabled,
    });
  },
  usePieceSet: (id: string) => {
    const { platform } = platformHooks.useCurrentPlatform();
    const query = useQuery({
      queryKey: pieceSetKeys.one(id),
      queryFn: () => pieceSetsApi.get(id),
      enabled: platform.plan.managePiecesEnabled && !!id,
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
  useUpdatePieceSet: () => {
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
      },
    });
  },
  useDeletePieceSet: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id }: PieceSetRef) => pieceSetsApi.delete(id),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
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
  useAssignProjects: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, projectIds }: PieceSetProjectsParams) =>
        pieceSetsApi.assignProjects(id, { projectIds }),
      onSuccess: (_, { id }) => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.one(id) });
        queryClient.invalidateQueries({ queryKey: ['projects-for-platforms'] });
        pieceCacheUtils.invalidatePieceCaches(queryClient);
        projectCollectionUtils.refetchProjects();
      },
      meta: {
        errorTitle: t("Couldn't save changes"),
        success: ({ name }: PieceSetProjectsParams) => ({
          verb: 'updated',
          name,
        }),
      },
    });
  },
  useBulkRemoveProjects: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, projectIds }: PieceSetProjectsParams) =>
        Promise.all(
          projectIds.map((projectId) =>
            pieceSetsApi.removeProject(id, projectId),
          ),
        ),
      onSettled: (_, __, { id }) => {
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.all });
        queryClient.invalidateQueries({ queryKey: pieceSetKeys.one(id) });
        queryClient.invalidateQueries({ queryKey: ['projects-for-platforms'] });
        pieceCacheUtils.invalidatePieceCaches(queryClient);
        projectCollectionUtils.refetchProjects();
      },
      meta: {
        errorTitle: t("Couldn't save changes"),
        success: ({ name }: PieceSetProjectsParams) => ({
          verb: 'updated',
          name,
        }),
      },
    });
  },
};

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

type PieceSetProjectsParams = PieceSetRef & { projectIds: string[] };

type PieceSetsPageParams = {
  cursor?: string;
  limit?: number;
  name?: string;
};
