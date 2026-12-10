import {
  KnowledgeBaseEmbeddingSource,
  KnowledgeBaseFile,
  KnowledgeBaseFileListItem,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const knowledgeBaseApi = {
  list(): Promise<KnowledgeBaseFileListItem[]> {
    const projectId = authenticationSession.getProjectId()!;
    return api.get<KnowledgeBaseFileListItem[]>('/v1/knowledge-base/files', {
      projectId,
    });
  },
  embeddingSource(): Promise<KnowledgeBaseEmbeddingSource> {
    const projectId = authenticationSession.getProjectId()!;
    return api.get<KnowledgeBaseEmbeddingSource>(
      '/v1/knowledge-base/files/embedding-source',
      { projectId },
    );
  },
  upload(formData: FormData): Promise<KnowledgeBaseFile> {
    const projectId = authenticationSession.getProjectId()!;
    return api.any<KnowledgeBaseFile>(
      `/v1/knowledge-base/files/upload?projectId=${encodeURIComponent(
        projectId,
      )}`,
      {
        method: 'POST',
        data: formData,
      },
    );
  },
  delete(fileId: string): Promise<void> {
    const projectId = authenticationSession.getProjectId()!;
    return api.delete<void>(`/v1/knowledge-base/files/${fileId}`, {
      projectId,
    });
  },
};
