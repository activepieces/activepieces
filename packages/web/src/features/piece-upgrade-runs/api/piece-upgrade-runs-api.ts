import { SeekPage } from '@activepieces/core-utils';
import {
  ListPieceUpgradeRunsRequestQuery,
  PieceUpgradePreview,
  PieceUpgradeRun,
  PieceUpgradeRunSummary,
  PreviewPieceUpgradeRequestBody,
  StartPieceUpgradeRunRequestBody,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const pieceUpgradeRunsApi = {
  preview(request: PreviewPieceUpgradeRequestBody) {
    return api.post<PieceUpgradePreview>(
      '/v1/piece-upgrade-runs/preview',
      request,
    );
  },
  start(request: StartPieceUpgradeRunRequestBody) {
    return api.post<PieceUpgradeRun>('/v1/piece-upgrade-runs', request);
  },
  list(request: ListPieceUpgradeRunsRequestQuery) {
    return api.get<SeekPage<PieceUpgradeRunSummary>>(
      '/v1/piece-upgrade-runs',
      request,
    );
  },
  get(id: string) {
    return api.get<PieceUpgradeRun>(`/v1/piece-upgrade-runs/${id}`);
  },
  revert(id: string) {
    return api.post<PieceUpgradeRun>(`/v1/piece-upgrade-runs/${id}/revert`);
  },
};
