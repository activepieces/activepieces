import {
  GetDiagnosticsResponse,
  SetUpgradeItemStatusRequest,
  UpgradeItemStatusRecord,
  UpgradeReport,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const upgradesApi = {
  getReport({
    target,
  }: {
    target: string | undefined;
  }): Promise<UpgradeReport> {
    return api.get<UpgradeReport>(
      '/v1/upgrades/report',
      target ? { target } : undefined,
    );
  },
  refreshReport({
    target,
  }: {
    target: string | undefined;
  }): Promise<UpgradeReport> {
    return api.post<UpgradeReport>(
      '/v1/upgrades/report/refresh',
      target ? { target } : {},
    );
  },
  setItemStatus({
    itemId,
    request,
  }: {
    itemId: string;
    request: SetUpgradeItemStatusRequest;
  }): Promise<UpgradeItemStatusRecord | null> {
    return api.post<UpgradeItemStatusRecord | null>(
      `/v1/upgrades/items/${encodeURIComponent(itemId)}/status`,
      request,
    );
  },
  getDiagnostics(): Promise<GetDiagnosticsResponse> {
    return api.get<GetDiagnosticsResponse>('/v1/health/diagnostics');
  },
};
