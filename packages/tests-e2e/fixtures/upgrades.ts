import type { Route } from '@playwright/test';
import { test as base } from './index';

export const test = base.extend<{ upgradesReport: UpgradesReportFake }>({
  upgradesReport: async ({ page }, use) => {
    let hits = 0;
    let answered = false;
    const statuses = new Map<string, FakeItemStatus>();
    await use({
      answer: async ({ report, refreshed }) => {
        answered = true;
        await page.unroute(isReportRequest);
        await page.route(isReportRequest, async (route: Route) => {
          hits += 1;
          const target = new URL(route.request().url()).searchParams.get('target') ?? report.target;
          await route.fulfill({ status: 200, json: withStatuses({ report: forTarget({ report, target }), statuses }) });
        });
        await page.unroute(isRefreshRequest);
        await page.route(isRefreshRequest, async (route: Route) => {
          const body: { target?: string } = route.request().postDataJSON() ?? {};
          await route.fulfill({ status: 200, json: withStatuses({ report: forTarget({ report: refreshed ?? report, target: body.target ?? report.target }), statuses }) });
        });
        await page.unroute(isStatusRequest);
        await page.route(isStatusRequest, async (route: Route) => {
          const itemId = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-2) ?? '');
          const body: { status: string | null } = route.request().postDataJSON();
          if (body.status === null) {
            statuses.delete(itemId);
            await route.fulfill({ status: 200, json: null });
            return;
          }
          const record = { itemId, status: body.status, note: null, matchCountAtChange: 0, statusChangedBy: null, statusChangedAt: new Date().toISOString() };
          statuses.set(itemId, record);
          await route.fulfill({ status: 200, json: record });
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

export function checkedReport({ queueVariableSet = true }: { queueVariableSet?: boolean } = {}): FakeReport {
  const base = releaseFeedReport();
  const queueBreakingChange = breakingChange({ itemId: 'e2e-queue-variable', release: '0.96.0', title: 'E2E queue variable is renamed', impact: 'flows-fail' });
  return {
    ...base,
    checkedAt: queueVariableSet ? new Date().toISOString() : new Date(Date.now() - 5 * 60_000).toISOString(),
    items: [
      queueVariableSet
        ? { ...queueBreakingChange, status: 'affected', reviewReason: undefined, findings: [finding({ itemId: queueBreakingChange.itemId, subject: { envVar: 'AP_E2E_QUEUE_MODE' }, detail: 'AP_E2E_QUEUE_MODE is set on the app' })] }
        : { ...queueBreakingChange, status: 'pass', reviewReason: undefined },
      {
        ...breakingChange({ itemId: 'e2e-sheets-trigger', release: '0.97.0', title: 'E2E sheets trigger skips bulk rows', impact: 'flows-may-fail' }),
        status: 'affected',
        reviewReason: undefined,
        findings: [
          finding({ itemId: 'e2e-sheets-trigger', subject: { flowId: E2E_FLOW_ID, projectId: E2E_PROJECT_ID, stepName: 'trigger', pieceName: '@activepieces/piece-google-sheets' }, detail: 'Step "New Row Added" uses @activepieces/piece-google-sheets 0.21.4 in flow "E2E invoices", published version' }),
          finding({ itemId: 'e2e-sheets-trigger', subject: { connectionId: 'e2e-connection', pieceName: '@activepieces/piece-google-sheets' }, detail: 'Connection "E2E sheets" (OAUTH2)' }),
        ],
      },
      { ...breakingChange({ itemId: 'e2e-future-check', release: '0.97.0', title: 'E2E check from a newer release', impact: 'flows-may-fail' }), reviewReason: 'unsupported', runnableFrom: '0.97.0', findings: [finding({ itemId: 'e2e-future-check', subject: {}, detail: 'This version cannot run this check.', level: 'unsupported' })] },
      { ...breakingChange({ itemId: 'e2e-clean-check', release: '0.96.0', title: 'E2E index privilege is missing', impact: 'blocks-upgrade' }), status: 'pass', reviewReason: undefined },
      breakingChange({ itemId: 'e2e-no-check', release: '0.96.0', title: 'E2E breaking change without a check', impact: 'behavior-changes' }),
      {
        itemId: 'built-in/migrations/0.97.0',
        release: '0.97.0',
        title: '0.97.0 runs 3 blocking migrations at startup and 1 background migration after it',
        backupSuggested: true,
        status: 'affected',
        migrations: { blocking: 3, background: 1, breaking: ['E2EDropColumn1765000000000'] },
        findings: [finding({ itemId: 'built-in/migrations/0.97.0', subject: {}, detail: 'Migration E2EDropColumn1765000000000 cannot be rolled back' })],
      },
    ],
  };
}

export function pieceMigrationsReport(): FakeReport {
  const base = releaseFeedReport();
  return {
    ...base,
    items: [
      ...base.items,
      {
        itemId: 'built-in/piece-migrations',
        release: '0.97.0',
        title: 'Piece migrations: 3 steps move to newer piece versions',
        impact: 'blocks-upgrade',
        status: 'affected',
        pieceMoves: {
          stepCount: 3,
          flowCount: 2,
          groups: [
            {
              piece: '@activepieces/piece-jira-cloud',
              pieceDisplayName: 'Jira Cloud',
              from: '1.1.0',
              to: '1.2.0',
              release: '0.97.0',
              targetInCatalogue: false,
              stepCount: 1,
              flowCount: 1,
              steps: [{ flowId: E2E_SECOND_FLOW_ID, flowName: 'E2E tickets', projectId: E2E_PROJECT_ID, stepName: 'step_1', stepDisplayName: 'Create issue', states: ['draft'] }],
            },
            {
              piece: '@activepieces/piece-google-sheets',
              pieceDisplayName: 'Google Sheets',
              from: '0.21.4',
              to: '0.21.5',
              release: '0.96.0',
              targetInCatalogue: true,
              stepCount: 2,
              flowCount: 1,
              steps: [
                { flowId: E2E_FLOW_ID, flowName: 'E2E invoices', projectId: E2E_PROJECT_ID, stepName: 'step_1', stepDisplayName: 'Add row', states: ['published', 'draft'] },
                { flowId: E2E_FLOW_ID, flowName: 'E2E invoices', projectId: E2E_PROJECT_ID, stepName: 'trigger', stepDisplayName: 'New Row Added', states: ['published'] },
              ],
            },
          ],
        },
        findings: [
          finding({ itemId: 'built-in/piece-migrations', subject: { pieceName: '@activepieces/piece-jira-cloud' }, detail: '1 step in 1 flow move from Jira Cloud 1.1.0 to 1.2.0, which is not in this instance\'s piece catalogue, so run piece sync before upgrading' }),
          finding({ itemId: 'built-in/piece-migrations', subject: { pieceName: '@activepieces/piece-google-sheets' }, detail: '2 steps in 1 flow move from Google Sheets 0.21.4 to 0.21.5' }),
        ],
      },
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

function finding({ itemId, subject, detail, level = 'affected' }: { itemId: string; subject: Record<string, string>; detail: string; level?: string }): FakeFinding {
  return { itemId, checkId: 'check', level, subject, detail };
}

function isReportRequest(url: URL): boolean {
  return url.pathname.endsWith('/v1/upgrades/report');
}

function isStatusRequest(url: URL): boolean {
  return /\/v1\/upgrades\/items\/[^/]+\/status$/.test(url.pathname);
}

function withStatuses({ report, statuses }: { report: FakeReport; statuses: Map<string, FakeItemStatus> }): FakeReport {
  const databaseChanges = statuses.get(`built-in/migrations/target/${report.target}`);
  return {
    ...report,
    items: report.items.map((item) => {
      const itemStatus = statuses.get(item.itemId) ?? (item.itemId.startsWith('built-in/migrations/') ? databaseChanges : undefined);
      return itemStatus === undefined ? item : { ...item, itemStatus };
    }),
  };
}

function isRefreshRequest(url: URL): boolean {
  return url.pathname.endsWith('/v1/upgrades/report/refresh');
}

type FakeItemStatus = { itemId: string; status: string; note: null; matchCountAtChange: number; statusChangedBy: null; statusChangedAt: string };

type FakeFinding = { itemId: string; checkId: string; level: string; subject: Record<string, string>; detail: string };

type FakeReportItem = {
  itemId: string;
  release: string;
  title: string;
  impact?: string;
  affects?: unknown;
  body?: string;
  status: string;
  reviewReason?: string;
  runnableFrom?: string;
  migrations?: { blocking: number; background: number; breaking: string[] };
  backupSuggested?: boolean;
  itemStatus?: FakeItemStatus;
  pieceMoves?: FakePieceMoves;
  findings: FakeFinding[];
};

type FakePieceMoves = {
  stepCount: number;
  flowCount: number;
  groups: {
    piece: string;
    pieceDisplayName?: string;
    from: string;
    to: string;
    release: string;
    targetInCatalogue: boolean;
    stepCount: number;
    flowCount: number;
    steps: { flowId: string; flowName: string; projectId?: string; stepName: string; stepDisplayName: string; states: string[] }[];
  }[];
};

export const E2E_FLOW_ID = 'e2eUpgradesFlow00000001';
export const E2E_SECOND_FLOW_ID = 'e2eUpgradesFlow00000002';
export const E2E_PROJECT_ID = 'e2eUpgradesProject00001';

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
  answer: (params: { report: FakeReport; refreshed?: FakeReport }) => Promise<void>;
  hits: () => number;
};

