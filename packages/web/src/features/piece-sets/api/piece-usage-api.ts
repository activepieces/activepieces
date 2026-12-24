import { GetPieceUsageResponse } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api';

export const pieceUsageApi = {
  get(pieceName: string): Promise<GetPieceUsageResponse> {
    return api.get<GetPieceUsageResponse>(
      `/v1/pieces/${encodeURIComponent(pieceName)}/usage`,
    );
  },
};

export const pieceUsageKeys = {
  one: (pieceName: string) => ['piece-usage', pieceName] as const,
};

export const pieceUsageQueries = {
  usePieceUsage: ({
    pieceName,
    enabled,
    staleTime = 0,
  }: {
    pieceName: string;
    enabled: boolean;
    staleTime?: number;
  }) =>
    useQuery({
      queryKey: pieceUsageKeys.one(pieceName),
      queryFn: () => pieceUsageApi.get(pieceName),
      enabled,
      staleTime,
      retry: false,
    }),
};
