import {
  ListPlatformSettingsResponse,
  PlatformConfiguration,
  UpdatePlatformConfigurationRequestBody,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const platformConfigurationApi = {
  get() {
    return api.get<PlatformConfiguration>('/v1/platform-configurations');
  },
  listSettings() {
    return api.get<ListPlatformSettingsResponse>(
      '/v1/platform-configurations/settings',
    );
  },
  update(request: UpdatePlatformConfigurationRequestBody) {
    return api.post<PlatformConfiguration>(
      '/v1/platform-configurations',
      request,
    );
  },
};
