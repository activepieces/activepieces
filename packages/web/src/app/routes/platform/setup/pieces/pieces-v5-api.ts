import { partition } from '@activepieces/core-utils';
import {
  isPieceVisible,
  ListPieceConnectionCountsResponse,
  PieceSet,
} from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';

import { pieceSetsApi } from '@/features/piece-sets';
import { platformHooks } from '@/hooks/platform-hooks';
import { api } from '@/lib/api';

export const piecesV5Api = {
  connectionCounts() {
    return api.get<ListPieceConnectionCountsResponse>(
      '/v1/platform-app-connections/piece-counts',
    );
  },
};

export const piecesV5Keys = {
  connectionCounts: ['platform-app-connections', 'piece-counts'] as const,
  topConnections: ({
    pieceName,
    includeErrors,
  }: {
    pieceName: string;
    includeErrors: boolean;
  }) =>
    [
      'platform-app-connections',
      'piece-page',
      pieceName,
      { includeErrors },
    ] as const,
  allPieceSets: ['piece-sets', 'all'] as const,
};

export const piecesV5Queries = {
  useConnectionCounts: () =>
    useQuery({
      queryKey: piecesV5Keys.connectionCounts,
      queryFn: async () => {
        const response = await piecesV5Api.connectionCounts();
        return new Map(response.data.map((count) => [count.pieceName, count]));
      },
    }),
  useAllPieceSets: () => {
    const { platform } = platformHooks.useCurrentPlatform();
    return useQuery({
      queryKey: piecesV5Keys.allPieceSets,
      enabled: platform.plan.managePiecesEnabled,
      queryFn: () => listAllPieceSets({ cursor: undefined, collected: [] }),
    });
  },
};

export const piecesV5Utils = {
  setsIncludingPiece({
    sets,
    pieceName,
  }: {
    sets: PieceSet[];
    pieceName: string;
  }): PieceSet[] {
    return sets.filter((set) =>
      isPieceVisible({ pieces: set.config.pieces, name: pieceName }),
    );
  },
  isPieceInSet({ set, pieceName }: { set: PieceSet; pieceName: string }) {
    return isPieceVisible({ pieces: set.config.pieces, name: pieceName });
  },
  isSharedSet,
  splitSets(sets: PieceSet[]): {
    shared: PieceSet[];
    projectSpecific: PieceSet[];
  } {
    const [shared, projectSpecific] = partition(sets, isSharedSet);
    return { shared, projectSpecific };
  },
  pieceRoute(pieceName: string) {
    return `/platform/pieces/${encodeURIComponent(pieceName)}`;
  },
};

function isSharedSet(set: PieceSet): boolean {
  return set.generatedForProjectId === null;
}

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
