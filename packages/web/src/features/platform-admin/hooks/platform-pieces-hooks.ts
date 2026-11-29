import { PieceSelectorConfig } from '@activepieces/shared';
import {
  MutationMeta,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';

import { platformApi } from '@/api/platforms-api';
import { pieceCacheUtils, piecesApi } from '@/features/pieces';

export const platformPiecesMutations = {
  useTogglePiecePin: ({
    platformId,
    pinnedPieces,
    refetch,
  }: {
    platformId: string;
    pinnedPieces: string[];
    refetch: () => Promise<void>;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async ({ pieceName, pinned }: TogglePinParams) => {
        const newPinnedPieces = pinned
          ? pinnedPieces.filter((name) => name !== pieceName)
          : [...pinnedPieces, pieceName];
        await platformApi.update({ pinnedPieces: newPinnedPieces }, platformId);
        await refetch();
      },
      onSuccess: () => {
        pieceCacheUtils.invalidatePieceCaches(queryClient);
      },
      meta: {
        success: ({ displayName, pinned }: TogglePinParams) => ({
          verb: pinned ? 'unpinned' : 'pinned',
          name: displayName,
        }),
      },
    });
  },
  useSavePieceSelector: ({
    platformId,
    refetch,
    meta,
  }: {
    platformId: string;
    refetch: () => Promise<void>;
    meta?: MutationMeta;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async ({
        successMessage: _successMessage,
        ...request
      }: {
        pieceSelectorConfig: PieceSelectorConfig | null;
        pinnedPieces: string[];
        successMessage?: string;
      }) => {
        await platformApi.update(request, platformId);
        await refetch();
      },
      onSuccess: () => {
        pieceCacheUtils.invalidatePieceCaches(queryClient);
      },
      meta: {
        errorTitle: t("Couldn't save changes"),
        success: { verb: 'saved', name: t('Piece selector') },
        ...meta,
      },
    });
  },
  useSyncPieces: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async () => {
        await piecesApi.syncFromCloud();
      },
      onSuccess: () => {
        pieceCacheUtils.invalidatePieceCaches(queryClient);
      },
      meta: { success: { verb: 'synced', name: t('Pieces') } },
    });
  },
};

type TogglePinParams = {
  pieceName: string;
  displayName: string;
  pinned: boolean;
};
