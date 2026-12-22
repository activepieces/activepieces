import {
  AiToolConfigWithoutSensitiveData,
  CreateAiToolConfigRequest,
  UpdateAiToolConfigRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const aiToolConfigApi = {
  listWithSaved() {
    return api.get<AiToolConfigWithoutSensitiveData[]>('/v1/ai-tools', {
      include: 'saved',
    });
  },
  upsert(request: CreateAiToolConfigRequest): Promise<void> {
    return api.post('/v1/ai-tools', request);
  },
  update(id: string, request: UpdateAiToolConfigRequest): Promise<void> {
    return api.post(`/v1/ai-tools/${id}`, request);
  },
};
