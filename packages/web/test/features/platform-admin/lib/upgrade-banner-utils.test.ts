import { ApEdition, UpgradeBannerState } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { upgradeBannerUtils } from '@/features/platform-admin/lib/upgrade-banner-utils';

describe('upgradeBannerUtils.isEnabled', () => {
  it.each([
    { edition: ApEdition.ENTERPRISE, expected: true },
    { edition: ApEdition.COMMUNITY, expected: false },
    { edition: ApEdition.CLOUD, expected: false },
    { edition: null, expected: false },
    { edition: undefined, expected: false },
  ])('asks for the banner on $edition: $expected', ({ edition, expected }) => {
    expect(upgradeBannerUtils.isEnabled({ edition })).toBe(expected);
  });
});

describe('upgradeBannerUtils.bannerTag', () => {
  it('returns the newest tag on a Platform Admin page when the server says to show it', () => {
    expect(
      upgradeBannerUtils.bannerTag({
        state: state({}),
        pathname: '/platform/projects',
      }),
    ).toBe('0.97.0');
  });

  it('hides the banner on the Upgrades page and its subpaths', () => {
    expect(
      upgradeBannerUtils.bannerTag({
        state: state({}),
        pathname: '/platform/upgrades',
      }),
    ).toBeNull();
    expect(
      upgradeBannerUtils.bannerTag({
        state: state({}),
        pathname: '/platform/upgrades/anything',
      }),
    ).toBeNull();
    expect(
      upgradeBannerUtils.bannerTag({
        state: state({}),
        pathname: '/platform/upgrades-old',
      }),
    ).toBe('0.97.0');
  });

  it('hides the banner when it is dismissed, the state has not loaded, or no release is newer', () => {
    expect(
      upgradeBannerUtils.bannerTag({
        state: state({ show: false, dismissedTag: '0.97.0' }),
        pathname: '/platform/projects',
      }),
    ).toBeNull();
    expect(
      upgradeBannerUtils.bannerTag({
        state: undefined,
        pathname: '/platform/projects',
      }),
    ).toBeNull();
    expect(
      upgradeBannerUtils.bannerTag({
        state: state({ show: false, dot: false, latestTag: null }),
        pathname: '/platform/projects',
      }),
    ).toBeNull();
  });
});

describe('upgradeBannerUtils.showDot', () => {
  it('keeps the dot after the banner is dismissed and drops it when no release is newer', () => {
    expect(
      upgradeBannerUtils.showDot({
        state: state({ show: false, dismissedTag: '0.97.0' }),
      }),
    ).toBe(true);
    expect(
      upgradeBannerUtils.showDot({ state: state({ show: false, dot: false }) }),
    ).toBe(false);
    expect(upgradeBannerUtils.showDot({ state: undefined })).toBe(false);
  });
});

function state(overrides: Partial<UpgradeBannerState>): UpgradeBannerState {
  return {
    runningTag: '0.95.0',
    latestTag: '0.97.0',
    dismissedTag: null,
    show: true,
    dot: true,
    ...overrides,
  };
}
