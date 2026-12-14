import { isNil } from '@activepieces/core-utils';
import { PieceSet } from '@activepieces/shared';
import { t } from 'i18next';

import { pieceSetQueries } from '@/features/piece-sets';

import {
  groupUtils,
  workerGroupsQueries,
} from '../../infra/workers/worker-groups/hooks';

import { PIECE_SETS_LIMIT } from './platform-project-queries';

export const projectLookups = {
  usePieceSet(pieceSetId: string | null): PieceSetLookup {
    const list = pieceSetQueries.usePieceSets({ limit: PIECE_SETS_LIMIT });
    const listed = list.data?.data.find((pieceSet) =>
      isNil(pieceSetId) ? pieceSet.isDefault : pieceSet.id === pieceSetId,
    );
    const missing = !isNil(list.data) && isNil(listed) && !isNil(pieceSetId);
    const byId = pieceSetQueries.usePieceSet(missing ? pieceSetId : '');
    const pieceSet = listed ?? (missing ? byId.data : undefined);
    return {
      pieceSet,
      name: isNil(pieceSetId)
        ? pieceSet?.name ?? t('All pieces')
        : pieceSet?.name ?? null,
      isDefault: isNil(pieceSetId) || (pieceSet?.isDefault ?? false),
      isLoading: list.isLoading || byId.isLoading,
      isError: list.isError || byId.isError,
    };
  },
  useWorkerGroupName(workerGroupId: string | null): WorkerGroupLookup {
    const overview = workerGroupsQueries.useOverview({ poll: false });
    if (isNil(workerGroupId)) {
      return { name: groupUtils.name(null), isLoading: false, isError: false };
    }
    const known = overview.data?.groups.some(
      (group) => group.label === workerGroupId,
    );
    return {
      name: known ? groupUtils.name(workerGroupId) : null,
      isLoading: overview.isLoading,
      isError: overview.isError,
    };
  },
};

type PieceSetLookup = {
  pieceSet: PieceSet | undefined;
  name: string | null;
  isDefault: boolean;
  isLoading: boolean;
  isError: boolean;
};

type WorkerGroupLookup = {
  name: string | null;
  isLoading: boolean;
  isError: boolean;
};
