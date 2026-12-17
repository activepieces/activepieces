import type { Route } from '@playwright/test';
import { test as base } from './index';

export const test = base.extend<{ upgradeBanner: UpgradeBannerFake }>({
  upgradeBanner: async ({ page }, use) => {
    let hits = 0;
    let served = false;
    await use({
      serveNewest: async ({ latestTag }) => {
        served = true;
        await page.unroute(isBannerRequest);
        await page.route(isBannerRequest, async (route: Route) => {
          hits += 1;
          const stored = await route.fetch();
          const { dismissedTag }: { dismissedTag: string | null } = await stored.json();
          await route.fulfill({ status: 200, json: { runningTag: RUNNING_TAG, latestTag, dismissedTag, show: dismissedTag !== latestTag, dot: true } });
        });
      },
      hits: () => hits,
    });
    if (served && hits === 0) {
      throw new Error('No GET /v1/upgrades/banner reached the fake feed. Set the fake before the page opens.');
    }
  },
});

export { expect } from '@playwright/test';

export function uniqueReleaseTag(): string {
  return `1.${Math.floor(Math.random() * 1_000_000)}.0`;
}

function isBannerRequest(url: URL): boolean {
  return url.pathname.endsWith('/v1/upgrades/banner');
}

const RUNNING_TAG = '0.95.0';

type UpgradeBannerFake = {
  serveNewest: (params: { latestTag: string }) => Promise<void>;
  hits: () => number;
};
