import { SeekPage } from '@activepieces/core-utils';
import {
  AssignProjectsRequestBody,
  CreatePieceSetRequestBody,
  DuplicatePieceSetRequestBody,
  ListPieceSetsRequestQuery,
  PieceSet,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const pieceSetsApi = {
  list(request: Partial<ListPieceSetsRequestQuery> = {}) {
    return api.get<SeekPage<PieceSet>>('/v1/piece-sets', request);
  },
  get(id: string) {
    return api.get<PieceSet>(`/v1/piece-sets/${id}`);
  },
  getDefault() {
    return api.get<PieceSet>('/v1/piece-sets/default');
  },
  getForProject(projectId: string) {
    return api.get<PieceSet>(`/v1/piece-sets/projects/${projectId}`);
  },
  create(request: CreatePieceSetRequestBody) {
    return api.post<PieceSet>('/v1/piece-sets', request);
  },
  update(id: string, request: UpdatePieceSetRequestBody) {
    return api.post<PieceSet>(`/v1/piece-sets/${id}`, request);
  },
  delete(id: string) {
    return api.delete<void>(`/v1/piece-sets/${id}`);
  },
  duplicate(id: string, request: DuplicatePieceSetRequestBody) {
    return api.post<PieceSet>(`/v1/piece-sets/${id}/duplicate`, request);
  },
  assignProjects(id: string, request: AssignProjectsRequestBody) {
    return api.post<void>(`/v1/piece-sets/${id}/projects`, request);
  },
  removeProject(id: string, projectId: string) {
    return api.delete<void>(`/v1/piece-sets/${id}/projects/${projectId}`);
  },
};
