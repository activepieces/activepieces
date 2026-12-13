import { isNil } from '@activepieces/core-utils';
import { ApEdition, UpgradeBannerState } from '@activepieces/shared';

export const upgradeBannerUtils = {
  isEnabled({ edition }: { edition: ApEdition | null | undefined }): boolean {
    return edition === ApEdition.ENTERPRISE;
  },
  bannerTag({
    state,
    pathname,
  }: {
    state: UpgradeBannerState | undefined;
    pathname: string;
  }): string | null {
    if (isNil(state) || !state.show || isUpgradesRoute(pathname)) {
      return null;
    }
    return state.latestTag;
  },
  showDot({ state }: { state: UpgradeBannerState | undefined }): boolean {
    return state?.dot === true;
  },
};

function isUpgradesRoute(pathname: string): boolean {
  return (
    pathname === UPGRADES_ROUTE || pathname.startsWith(`${UPGRADES_ROUTE}/`)
  );
}

const UPGRADES_ROUTE = '/platform/upgrades';
