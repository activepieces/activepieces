import {
  GetDiagnosticsResponse,
  SetUpgradeNoteStatusRequest,
  UpgradeNoteStatusRecord,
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
  setNoteStatus({
    noteId,
    request,
  }: {
    noteId: string;
    request: SetUpgradeNoteStatusRequest;
  }): Promise<UpgradeNoteStatusRecord | null> {
    return api.post<UpgradeNoteStatusRecord | null>(
      `/v1/upgrades/notes/${encodeURIComponent(noteId)}/status`,
      request,
    );
  },
  getDiagnostics(): Promise<GetDiagnosticsResponse> {
    return api.get<GetDiagnosticsResponse>('/v1/health/diagnostics');
  },
};
