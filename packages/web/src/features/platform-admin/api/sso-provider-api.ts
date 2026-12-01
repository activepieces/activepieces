import {
  CreateSsoProviderRequest,
  SsoProviderSummary,
  UpdateSsoProviderRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const ssoProviderApi = {
  list() {
    return api.get<SsoProviderSummary[]>('/v1/sso-providers');
  },
  create(request: CreateSsoProviderRequest) {
    return api.post<SsoProviderSummary>('/v1/sso-providers', request);
  },
  update({ id, request }: { id: string; request: UpdateSsoProviderRequest }) {
    return api.post<SsoProviderSummary>(`/v1/sso-providers/${id}`, request);
  },
  remove({ id }: { id: string }) {
    return api.delete<void>(`/v1/sso-providers/${id}`);
  },
};
