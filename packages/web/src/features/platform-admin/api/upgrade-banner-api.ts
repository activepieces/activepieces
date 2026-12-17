import { UpgradeBannerState } from '@activepieces/shared';

import { api } from '@/lib/api';

export const upgradeBannerApi = {
  get(): Promise<UpgradeBannerState> {
    return api.get<UpgradeBannerState>('/v1/upgrades/banner');
  },
  dismiss({ tag }: { tag: string }): Promise<UpgradeBannerState> {
    return api.post<UpgradeBannerState>('/v1/upgrades/banner/dismiss', {
      tag,
    });
  },
};
