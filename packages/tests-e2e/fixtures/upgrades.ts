import type { Route } from '@playwright/test';
import { test as base } from './index';

export const test = base.extend<{ upgradesReport: UpgradesReportFake }>({
  upgradesReport: async ({ page }, use) => {
    let hits = 0;
    let answered = false;
    await use({
      answer: async ({ report }) => {
        answered = true;
        await page.unroute(isReportRequest);
        await page.route(isReportRequest, async (route: Route) => {
          hits += 1;
          const target = new URL(route.request().url()).searchParams.get('target') ?? report.target;
          await route.fulfill({ status: 200, json: forTarget({ report, target }) });
        });
        await page.unroute(isRefreshRequest);
        await page.route(isRefreshRequest, async (route: Route) => {
          const body: { target?: string } = route.request().postDataJSON() ?? {};
          await route.fulfill({ status: 200, json: forTarget({ report, target: body.target ?? report.target }) });
        });
      },
      hits: () => hits,
    });
    if (answered && hits === 0) {
      throw new Error('No GET /v1/upgrades/report reached the fake report. Set the fake before the page opens.');
    }
  },
});

export { expect } from '@playwright/test';

export function releaseFeedReport({ target = '0.97.0' }: { target?: string } = {}): FakeReport {
  return {
    runningTag: '0.95.0',
    runningImageDigest: `sha256:${'e'.repeat(64)}`,
    latestTag: '0.97.0',
    hotfixTag: null,
    target,
    checkedAt: new Date().toISOString(),
    installMethod: 'other',
    feedStatus: 'ok',
    feedFreshness: { fetchedAt: new Date().toISOString(), ageSeconds: 60, stale: false },
    items: [
      breakingChange({ itemId: 'e2e-env-renamed', release: '0.96.0', title: 'E2E worker variable renamed', impact: 'flows-fail' }),
      breakingChange({ itemId: 'e2e-index-rebuild', release: '0.97.0', title: 'E2E index rebuild needs a privilege', impact: 'blocks-upgrade' }),
    ],
    releases: [
      { tag: '0.97.0', releasedAt: '2026-12-01T00:00:00.000Z', kind: 'minor', releaseNotes: '## E2E highlights\n\nFaster run lists.', breakingChanges: [{ id: 'e2e-index-rebuild', title: 'E2E index rebuild needs a privilege' }] },
      { tag: '0.96.1', releasedAt: '2026-11-20T00:00:00.000Z', kind: 'patch', breakingChanges: [] },
      { tag: '0.96.0', releasedAt: '2026-11-10T00:00:00.000Z', kind: 'minor', breakingChanges: [{ id: 'e2e-env-renamed', title: 'E2E worker variable renamed' }] },
    ],
  };
}

export function upToDateReport({ stale }: { stale: boolean }): FakeReport {
  const fetchedAt = stale ? '2026-01-02T03:04:05.000Z' : new Date().toISOString();
  return {
    ...releaseFeedReport({ target: '0.95.0' }),
    latestTag: '0.95.0',
    feedStatus: stale ? 'unreachable' : 'ok',
    feedFreshness: { fetchedAt, ageSeconds: stale ? 9_000_000 : 60, stale },
    items: [],
    releases: [],
  };
}

function forTarget({ report, target }: { report: FakeReport; target: string }): FakeReport {
  const upTo = (tag: string) => compareTags({ a: tag, b: target }) <= 0;
  return { ...report, target, items: report.items.filter((item) => upTo(item.release)) };
}

function compareTags({ a, b }: { a: string; b: string }): number {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  return left.map((part, index) => part - right[index]).find((diff) => diff !== 0) ?? 0;
}

function breakingChange({ itemId, release, title, impact }: { itemId: string; release: string; title: string; impact: string }): FakeReportItem {
  return {
    itemId,
    release,
    title,
    impact,
    affects: { editions: ['ce', 'ee'] },
    body: `Why it changed.\n\n#### What you need to do\n\nRun the E2E step for ${itemId}.`,
    status: 'review',
    reviewReason: 'no-check',
    findings: [],
  };
}

function isReportRequest(url: URL): boolean {
  return url.pathname.endsWith('/v1/upgrades/report');
}

function isRefreshRequest(url: URL): boolean {
  return url.pathname.endsWith('/v1/upgrades/report/refresh');
}

type FakeReportItem = { itemId: string; release: string; title: string; impact: string; affects: unknown; body: string; status: string; reviewReason: string; findings: unknown[] };

export type FakeReport = {
  runningTag: string;
  runningImageDigest: string | null;
  latestTag: string | null;
  hotfixTag: string | null;
  target: string;
  checkedAt: string;
  installMethod: string;
  feedStatus: string;
  feedFreshness: { fetchedAt: string | null; ageSeconds: number | null; stale: boolean };
  items: FakeReportItem[];
  releases: { tag: string; releasedAt: string; kind: string; releaseNotes?: string; breakingChanges: { id: string; title: string }[] }[];
};

type UpgradesReportFake = {
  answer: (params: { report: FakeReport }) => Promise<void>;
  hits: () => number;
};

