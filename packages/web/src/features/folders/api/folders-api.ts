import { SeekPage } from '@activepieces/core-utils';
import {
  CreateFolderRequest,
  Folder,
  FolderDto,
  ListFolderRequest,
  UpdateFolderRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const foldersApi = {
  async list({
    projectId = authenticationSession.getProjectId()!,
  }: {
    projectId?: string;
  } = {}): Promise<FolderDto[]> {
    const request: ListFolderRequest = {
      cursor: undefined,
      limit: FOLDERS_LIMIT,
      projectId,
    };
    const response = await api.get<SeekPage<FolderDto>>('/v1/folders', request);
    return response.data;
  },
  get(folderId: string) {
    return api.get<Folder>(`/v1/folders/${folderId}`);
  },
  create(req: CreateFolderRequest) {
    return api.post<FolderDto>('/v1/folders', req);
  },
  delete(folderId: string) {
    return api.delete<void>(`/v1/folders/${folderId}`);
  },
  renameFolder(folderId: string, req: UpdateFolderRequest) {
    return api.post<Folder>(`/v1/folders/${folderId}`, req);
  },
};

const FOLDERS_LIMIT = 1000000;
