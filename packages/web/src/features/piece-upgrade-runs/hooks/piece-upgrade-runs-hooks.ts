import {
  PieceUpgradeRun,
  PieceUpgradeRunStatus,
  StartPieceUpgradeRunRequestBody,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';

import { pieceUpgradeRunsApi } from '../api/piece-upgrade-runs-api';

export const pieceUpgradeRunKeys = {
  all: ['piece-upgrade-runs'] as const,
  preview: ({ pieceName, targetVersion }: PreviewParams) =>
    ['piece-upgrade-runs', 'preview', pieceName, targetVersion] as const,
  page: ({ pieceName, cursor, limit }: PageParams) =>
    [
      'piece-upgrade-runs',
      'page',
      pieceName,
      cursor ?? null,
      limit ?? null,
    ] as const,
  one: (id: string) => ['piece-upgrade-runs', id] as const,
};

export const pieceUpgradeRunQueries = {
  usePreview: ({ pieceName, targetVersion, enabled }: UsePreviewParams) =>
    useQuery({
      queryKey: pieceUpgradeRunKeys.preview({
        pieceName,
        targetVersion: targetVersion ?? '',
      }),
      queryFn: () =>
        pieceUpgradeRunsApi.preview({
          pieceName,
          targetVersion: targetVersion ?? '',
        }),
      enabled: enabled && !!targetVersion,
    }),
  useRuns: ({ pieceName, cursor, limit }: PageParams) =>
    useQuery({
      queryKey: pieceUpgradeRunKeys.page({ pieceName, cursor, limit }),
      queryFn: () => pieceUpgradeRunsApi.list({ pieceName, cursor, limit }),
      refetchInterval: (query) =>
        query.state.data?.data.some(
          (run) => run.status === PieceUpgradeRunStatus.RUNNING,
        )
          ? POLL_INTERVAL_MS
          : false,
    }),
  useRun: (id: string | null) =>
    useQuery({
      queryKey: pieceUpgradeRunKeys.one(id ?? ''),
      queryFn: () => pieceUpgradeRunsApi.get(id ?? ''),
      enabled: !!id,
      refetchInterval: (query) =>
        query.state.data?.status === PieceUpgradeRunStatus.RUNNING
          ? POLL_INTERVAL_MS
          : false,
    }),
};

export const pieceUpgradeRunMutations = {
  useStartRun: ({
    onSuccess,
  }: {
    onSuccess: (run: PieceUpgradeRun) => void;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (request: StartPieceUpgradeRunRequestBody) =>
        pieceUpgradeRunsApi.start(request),
      onSuccess: async (run) => {
        await queryClient.invalidateQueries({
          queryKey: pieceUpgradeRunKeys.all,
        });
        onSuccess(run);
      },
      meta: {
        errorTitle: t("Couldn't start the upgrade"),
      },
    });
  },
  useRevertRun: ({
    onSuccess,
  }: {
    onSuccess: (run: PieceUpgradeRun) => void;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (id: string) => pieceUpgradeRunsApi.revert(id),
      onSuccess: async (run) => {
        await queryClient.invalidateQueries({
          queryKey: pieceUpgradeRunKeys.all,
        });
        onSuccess(run);
      },
      meta: {
        errorTitle: t("Couldn't revert the upgrade"),
      },
    });
  },
};

const POLL_INTERVAL_MS = 2000;

type PreviewParams = {
  pieceName: string;
  targetVersion: string;
};

type UsePreviewParams = {
  pieceName: string;
  targetVersion: string | undefined;
  enabled: boolean;
};

type PageParams = {
  pieceName: string;
  cursor?: string;
  limit?: number;
};
