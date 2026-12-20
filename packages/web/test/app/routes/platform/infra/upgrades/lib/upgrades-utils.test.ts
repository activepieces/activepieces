import {
  BreakingChangeEdition,
  BreakingChangeImpact,
  BreakingChangeInstallMethod,
  GetDiagnosticsResponse,
  GetSystemHealthChecksResponse,
  ReleaseFeedStatus,
  ReleaseKind,
  UpgradeFinding,
  UpgradeFindingLevel,
  UpgradeInstallMethod,
  UpgradeItemStatus,
  UpgradePieceMoveGroup,
  UpgradeReport,
  UpgradeReportItem,
  UpgradeReportItemStatus,
  UpgradeReportRelease,
} from '@activepieces/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  BeforeRow,
  BeforeRowKind,
  FeedProblem,
  GoingBackKind,
  upgradesUtils,
} from '@/app/routes/platform/infra/upgrades/lib/upgrades-utils';

import { icuI18n } from '../../../../../../i18n/icu-i18n';

beforeAll(async () => {
  await icuI18n.init();
});

describe('upgradesUtils.breakingChangesForReview', () => {
  it('keeps breaking changes for this edition, drops built-in check items and orders by impact, then release', () => {
    const report = buildReport({
      items: [
        item({ itemId: 'removed', release: '0.95.0', impact: BreakingChangeImpact.FEATURE_REMOVED }),
        item({ itemId: 'late-blocker', release: '0.96.0', impact: BreakingChangeImpact.BLOCKS_UPGRADE }),
        item({ itemId: 'early-blocker', release: '0.95.0', impact: BreakingChangeImpact.BLOCKS_UPGRADE }),
        item({ itemId: 'no-impact', release: '0.95.0' }),
        item({ itemId: 'ce-only', release: '0.95.0', affects: { editions: [BreakingChangeEdition.CE] } }),
        item({ itemId: 'built-in/migrations/0.95.0', release: '0.95.0', impact: BreakingChangeImpact.FLOWS_MAY_FAIL }),
        item({ itemId: 'built-in/statement-timeout', release: '0.96.0', impact: BreakingChangeImpact.BLOCKS_UPGRADE }),
      ],
    });

    expect(ids({ report })).toEqual(['early-blocker', 'late-blocker', 'removed', 'no-impact']);
  });

  it('moves breaking changes marked done or not applicable below the open ones', () => {
    const report = buildReport({
      items: [
        item({ itemId: 'done-blocker', impact: BreakingChangeImpact.BLOCKS_UPGRADE, status: UpgradeItemStatus.DONE }),
        item({ itemId: 'open-behavior', impact: BreakingChangeImpact.BEHAVIOR_CHANGES }),
      ],
    });

    expect(ids({ report })).toEqual(['open-behavior', 'done-blocker']);
  });

  it('narrows by install method only when the breaking change names methods and the method is detected', () => {
    const helmOnly = { editions: [BreakingChangeEdition.EE], installMethods: [BreakingChangeInstallMethod.HELM] };
    const composeOnly = { editions: [BreakingChangeEdition.EE], installMethods: [BreakingChangeInstallMethod.COMPOSE] };
    const items = [item({ itemId: 'helm', affects: helmOnly }), item({ itemId: 'compose', affects: composeOnly }), item({ itemId: 'every' })];

    expect(ids({ report: buildReport({ items, installMethod: UpgradeInstallMethod.KUBERNETES }) })).toEqual(['every', 'helm']);
    expect(ids({ report: buildReport({ items, installMethod: UpgradeInstallMethod.COMPOSE }) })).toEqual(['compose', 'every']);
    expect(ids({ report: buildReport({ items, installMethod: UpgradeInstallMethod.OTHER }) })).toEqual(['compose', 'every', 'helm']);
  });
});

describe('upgradesUtils.reportSections', () => {
  it('puts matched breaking changes and the built-in items in Before you upgrade by impact, unchecked or failed breaking changes in review, and clean checks in not found', () => {
    const report = buildReport({
      target: '0.97.0',
      items: [
        item({ itemId: 'matched-behavior', impact: BreakingChangeImpact.BEHAVIOR_CHANGES, reportStatus: UpgradeReportItemStatus.AFFECTED }),
        item({ itemId: 'matched-blocker', impact: BreakingChangeImpact.BLOCKS_UPGRADE, reportStatus: UpgradeReportItemStatus.AFFECTED }),
        item({ itemId: 'matched-done', impact: BreakingChangeImpact.BLOCKS_UPGRADE, reportStatus: UpgradeReportItemStatus.AFFECTED, status: UpgradeItemStatus.DONE }),
        item({ itemId: 'no-check' }),
        item({ itemId: 'failed', reportStatus: UpgradeReportItemStatus.ERROR }),
        item({ itemId: 'clean', reportStatus: UpgradeReportItemStatus.PASS }),
        migrations({ release: '0.97.0', breaking: [] }),
        migrations({ release: '0.96.0', breaking: ['DropOldColumn1700000000000'] }),
        item({ itemId: 'built-in/statement-timeout', impact: BreakingChangeImpact.BLOCKS_UPGRADE, reportStatus: UpgradeReportItemStatus.PASS }),
      ],
    });
    const breakingChanges = upgradesUtils.breakingChangesForReview({ report, edition: BreakingChangeEdition.EE });

    const sections = upgradesUtils.reportSections({ report, breakingChanges });

    expect(sections.before.map((row) => (row.kind === BeforeRowKind.MIGRATIONS ? row.items.map((migration) => migration.itemId).join('+') : row.item.itemId))).toEqual([
      'matched-blocker',
      'built-in/migrations/0.96.0+built-in/migrations/0.97.0',
      'matched-behavior',
      'matched-done',
      'built-in/statement-timeout',
    ]);
    expect(sections.before.filter((row) => upgradesUtils.isOpenAction({ row })).length).toBe(1);
    expect(sections.review.map((breakingChange) => breakingChange.itemId)).toEqual(['failed', 'no-check']);
    expect(sections.notFound.map((breakingChange) => breakingChange.itemId)).toEqual(['clean']);
  });
});

describe('upgradesUtils.isOpenAction', () => {
  it('counts only open breaking changes that block the upgrade or make flows fail, never behavior changes, removed features or handled breaking changes', () => {
    const report = buildReport({
      items: [
        affected({
          itemId: 'blocker',
          impact: BreakingChangeImpact.BLOCKS_UPGRADE,
        }),
        affected({ itemId: 'fails', impact: BreakingChangeImpact.FLOWS_FAIL }),
        affected({
          itemId: 'may-fail',
          impact: BreakingChangeImpact.FLOWS_MAY_FAIL,
        }),
        affected({
          itemId: 'behavior',
          impact: BreakingChangeImpact.BEHAVIOR_CHANGES,
        }),
        affected({
          itemId: 'removed',
          impact: BreakingChangeImpact.FEATURE_REMOVED,
        }),
        affected({
          itemId: 'done',
          impact: BreakingChangeImpact.BLOCKS_UPGRADE,
          status: UpgradeItemStatus.DONE,
        }),
        affected({
          itemId: 'not-applicable',
          impact: BreakingChangeImpact.FLOWS_FAIL,
          status: UpgradeItemStatus.NOT_APPLICABLE,
        }),
      ],
    });

    expect(openActionIds({ report })).toEqual([
      'blocker',
      'fails',
      'may-fail',
    ]);
  });

  it('counts nothing when only behavior changes and removed features matched', () => {
    const report = buildReport({
      items: [
        affected({
          itemId: 'behavior',
          impact: BreakingChangeImpact.BEHAVIOR_CHANGES,
        }),
        affected({
          itemId: 'removed',
          impact: BreakingChangeImpact.FEATURE_REMOVED,
        }),
      ],
    });

    expect(openActionIds({ report })).toEqual([]);
  });
});

describe('upgradesUtils database changes', () => {
  it('suggests a backup when a migration in range cannot be undone, without making it an action or giving it an impact', () => {
    const items = [migrations({ release: '0.96.0', breaking: ['DropOldColumn1700000000000'] }), migrations({ release: '0.97.0', breaking: [] })];
    const row: BeforeRow = { kind: BeforeRowKind.MIGRATIONS, items };

    expect(upgradesUtils.backupSuggested({ items })).toBe(true);
    expect(upgradesUtils.beforeRowImpact({ row })).toBeUndefined();
    expect(upgradesUtils.isOpenAction({ row })).toBe(false);
  });

  it('stays informational when every migration in range can be rolled back', () => {
    const items = [migrations({ release: '0.97.0', breaking: [] })];
    const row: BeforeRow = { kind: BeforeRowKind.MIGRATIONS, items };

    expect(upgradesUtils.backupSuggested({ items })).toBe(false);
    expect(upgradesUtils.beforeRowImpact({ row })).toBeUndefined();
    expect(upgradesUtils.isOpenAction({ row })).toBe(false);
  });

  it('treats marked database changes and a marked statement_timeout check like marked breaking changes: handled, never an action, ranked with the handled rows', () => {
    const done = { itemId: 'built-in/migrations/target/0.97.0', status: UpgradeItemStatus.DONE, note: null, matchCountAtChange: 1, statusChangedBy: null, statusChangedAt: '2026-12-08T09:00:00.000Z' };
    const report = buildReport({
      target: '0.97.0',
      items: [
        item({ itemId: 'behavior', impact: BreakingChangeImpact.BEHAVIOR_CHANGES, reportStatus: UpgradeReportItemStatus.AFFECTED }),
        { ...migrations({ release: '0.96.0', breaking: ['DropOldColumn1700000000000'] }), itemStatus: done },
        { ...migrations({ release: '0.97.0', breaking: [] }), itemStatus: done },
        {
          ...item({ itemId: 'built-in/statement-timeout', impact: BreakingChangeImpact.BLOCKS_UPGRADE, reportStatus: UpgradeReportItemStatus.AFFECTED }),
          itemStatus: { ...done, itemId: 'built-in/statement-timeout', status: UpgradeItemStatus.NOT_APPLICABLE },
        },
      ],
    });

    const before = upgradesUtils.reportSections({ report, breakingChanges: upgradesUtils.breakingChangesForReview({ report, edition: BreakingChangeEdition.EE }) }).before;

    expect(before.map((row) => [row.kind, upgradesUtils.rowItemStatus({ row })?.status])).toEqual([
      [BeforeRowKind.BREAKING_CHANGE, undefined],
      [BeforeRowKind.STATEMENT_TIMEOUT, UpgradeItemStatus.NOT_APPLICABLE],
      [BeforeRowKind.MIGRATIONS, UpgradeItemStatus.DONE],
    ]);
    expect(before.filter((row) => upgradesUtils.isOpenAction({ row }))).toEqual([]);
  });

  it('places the database changes after the actions and before behavior changes when a backup is suggested, and with the informational rows otherwise', () => {
    const breakingChanges = [
      item({ itemId: 'behavior', impact: BreakingChangeImpact.BEHAVIOR_CHANGES, reportStatus: UpgradeReportItemStatus.AFFECTED }),
      item({ itemId: 'may-fail', impact: BreakingChangeImpact.FLOWS_MAY_FAIL, reportStatus: UpgradeReportItemStatus.AFFECTED }),
      item({ itemId: 'removed', impact: BreakingChangeImpact.FEATURE_REMOVED, reportStatus: UpgradeReportItemStatus.AFFECTED }),
    ];
    const order = ({ breaking }: { breaking: string[] }) => {
      const report = buildReport({ items: [...breakingChanges, migrations({ release: '0.96.0', breaking })] });
      return upgradesUtils
        .reportSections({ report, breakingChanges: upgradesUtils.breakingChangesForReview({ report, edition: BreakingChangeEdition.EE }) })
        .before.map((row) => (row.kind === BeforeRowKind.MIGRATIONS ? 'database-changes' : row.item.itemId));
    };

    expect(order({ breaking: ['DropOldColumn1700000000000'] })).toEqual(['may-fail', 'database-changes', 'behavior', 'removed']);
    expect(order({ breaking: [] })).toEqual(['may-fail', 'behavior', 'removed', 'database-changes']);
  });
});

describe('piece migrations in Before you upgrade', () => {
  it('ranks a move onto a version missing from the catalogue with the blockers, and a passed check last', () => {
    const blocking = pieceMigrations({ groups: [group({ piece: SHEETS, targetInCatalogue: false })] });
    const report = buildReport({
      items: [
        item({ itemId: 'matched-behavior', impact: BreakingChangeImpact.BEHAVIOR_CHANGES, reportStatus: UpgradeReportItemStatus.AFFECTED }),
        blocking,
      ],
    });
    const breakingChanges = upgradesUtils.breakingChangesForReview({ report, edition: BreakingChangeEdition.EE });

    const sections = upgradesUtils.reportSections({ report, breakingChanges });

    expect(breakingChanges.map((breakingChange) => breakingChange.itemId)).toEqual(['matched-behavior']);
    expect(sections.before.map((row) => [row.kind, row.kind === BeforeRowKind.MIGRATIONS ? null : row.item.itemId])).toEqual([
      [BeforeRowKind.PIECE_MIGRATIONS, 'built-in/piece-migrations'],
      [BeforeRowKind.BREAKING_CHANGE, 'matched-behavior'],
    ]);
    expect(upgradesUtils.beforeRowImpact({ row: sections.before[0] })).toBe(BreakingChangeImpact.BLOCKS_UPGRADE);
    expect(upgradesUtils.isOpenAction({ row: sections.before[0] })).toBe(true);

    const passed = { kind: BeforeRowKind.PIECE_MIGRATIONS as const, item: pieceMigrations({ groups: [] }) };
    expect(upgradesUtils.beforeRowImpact({ row: passed })).toBeUndefined();
    expect(upgradesUtils.isOpenAction({ row: passed })).toBe(false);
  });

  it('treats a marked piece migrations item as handled, not an action', () => {
    const blocking = pieceMigrations({ groups: [group({ piece: SHEETS, targetInCatalogue: false })] });
    const marked = {
      ...blocking,
      itemStatus: { itemId: blocking.itemId, status: UpgradeItemStatus.DONE, note: null, matchCountAtChange: 1, statusChangedBy: null, statusChangedAt: '2026-12-08T09:00:00.000Z' },
    };
    const row: BeforeRow = { kind: BeforeRowKind.PIECE_MIGRATIONS, item: marked };

    expect(upgradesUtils.rowItemStatus({ row })?.status).toBe(UpgradeItemStatus.DONE);
    expect(upgradesUtils.isOpenAction({ row })).toBe(false);
  });

  it('summarises steps, flows and pieces, and counts the targets missing from the catalogue', () => {
    const moves = pieceMigrations({ groups: [group({ piece: SHEETS, targetInCatalogue: false }), group({ piece: SHEETS, from: '0.21.3' }), group({ piece: DRIVE })] }).pieceMoves;

    expect(upgradesUtils.pieceMovesSummary({ moves })).toEqual({ steps: 7, flows: 4, pieces: 2, missingTargets: 1 });
    expect(upgradesUtils.pieceMovesSummary({ moves: undefined })).toEqual({ steps: 0, flows: 0, pieces: 0, missingTargets: 0 });
  });

  it('names a piece by its catalogue name, or by its package when the catalogue has none', () => {
    expect(upgradesUtils.pieceName({ group: group({ piece: SHEETS, pieceDisplayName: 'Google Sheets' }) })).toBe('Google Sheets');
    expect(upgradesUtils.pieceName({ group: group({ piece: DRIVE }) })).toBe('google drive');
  });
});

describe('upgradesUtils.subjectSummary', () => {
  it('counts flows, projects and connections once each, leaves a flow\'s own project out of projects, names where an env var is set, and ignores findings that are not matches', () => {
    const summary = upgradesUtils.subjectSummary({
      findings: [
        finding({ subject: { flowId: 'f1', stepName: 'step_1', projectId: 'p1' } }),
        finding({ subject: { flowId: 'f1', stepName: 'step_2', projectId: 'p1' } }),
        finding({ subject: { flowId: 'f2', stepName: 'step_1', projectId: 'p1' } }),
        finding({ subject: { connectionId: 'c1', pieceName: 'slack' } }),
        finding({ subject: { pieceName: 'gmail' } }),
        finding({ subject: { projectId: 'p2' } }),
        finding({ subject: { projectId: 'p3' } }),
        finding({ subject: { envVar: 'AP_X', workerId: 'w1' } }),
        finding({ subject: { setting: 'statement_timeout' } }),
        finding({ subject: { envVar: 'AP_Y' }, level: UpgradeFindingLevel.ERROR }),
      ],
    });

    expect(summary).toEqual({ flows: 2, projects: 2, connections: 2, envOnApp: false, envOnWorkers: true, settings: ['statement_timeout'], findings: 9 });
  });
});

describe('upgradesUtils.cannotCheck', () => {
  it('keeps the unsupported findings that name what could not be checked, and leaves out matches and the whole-check notice', () => {
    const worker = finding({ subject: { envVar: 'AP_X', workerId: 'w1' }, level: UpgradeFindingLevel.UNSUPPORTED });
    const unchecked = upgradesUtils.cannotCheck({
      findings: [
        worker,
        finding({ subject: {}, level: UpgradeFindingLevel.UNSUPPORTED }),
        finding({ subject: { envVar: 'AP_X' } }),
        finding({ subject: { envVar: 'AP_X', workerId: 'w2' }, level: UpgradeFindingLevel.ERROR }),
      ],
    });

    expect(unchecked).toEqual([worker]);
  });
});

describe('upgradesUtils.goingBack', () => {
  it('needs the backup for a breaking migration and the rollback command otherwise, however many releases are in range', () => {
    const breaking = migrations({ release: '0.96.0', breaking: ['DropOldColumn1700000000000'] });
    const plain = migrations({ release: '0.96.0', breaking: [] });
    const later = migrations({ release: '0.97.0', breaking: [] });

    expect(upgradesUtils.goingBack({ migrations: [breaking, later] })).toEqual({ kind: GoingBackKind.RESTORE, breaking: ['DropOldColumn1700000000000'] });
    expect(upgradesUtils.goingBack({ migrations: [plain, later] }).kind).toBe(GoingBackKind.ROLLBACK);
    expect(upgradesUtils.goingBack({ migrations: [plain] }).kind).toBe(GoingBackKind.ROLLBACK);
  });
});

describe('upgradesUtils.whatYouNeedToDo', () => {
  it('returns the section under the heading, up to the next heading of the same level', () => {
    const body = 'Context first.\n\n#### What you need to do\n\nRename `A` to `B`.\n\n```sh\nexport B=1\n```\n\n#### Background\n\nWhy it changed.';

    expect(upgradesUtils.whatYouNeedToDo({ body })).toBe('Rename `A` to `B`.\n\n```sh\nexport B=1\n```');
  });

  it('keeps deeper headings inside the section and returns the whole body when the heading is missing', () => {
    expect(upgradesUtils.whatYouNeedToDo({ body: '## What you need to do\nStep one.\n### Helm\nSet a value.\n## Next\nNo.' })).toBe('Step one.\n### Helm\nSet a value.');
    expect(upgradesUtils.whatYouNeedToDo({ body: '  Only prose.  ' })).toBe('Only prose.');
  });

  it('does not end the section at a shell comment inside a code block', () => {
    const body = '#### What you need to do\n\n```sh\n# rename it\nexport B=1\n```\n\nThen restart.\n#### Background\nNo.';

    expect(upgradesUtils.whatYouNeedToDo({ body })).toBe('```sh\n# rename it\nexport B=1\n```\n\nThen restart.');
  });
});

describe('upgradesUtils.releasesInRange', () => {
  it('keeps releases up to the target, newest first, and drops a release candidate that is not the target', () => {
    const releases = [release({ tag: '0.97.0' }), release({ tag: '0.96.0' }), release({ tag: '0.96.0-rc.1', kind: ReleaseKind.RC }), release({ tag: '0.95.1' })];

    expect(upgradesUtils.releasesInRange({ report: buildReport({ releases, target: '0.96.0' }) }).map((r) => r.tag)).toEqual(['0.96.0', '0.95.1']);
    expect(upgradesUtils.releasesInRange({ report: buildReport({ releases, target: '0.96.0-rc.1' }) }).map((r) => r.tag)).toEqual(['0.96.0-rc.1', '0.95.1']);
  });

  it('skips hotfixes on the running version line, unless one is the target', () => {
    const releases = [
      release({ tag: '0.95.0' }),
      release({ tag: '0.94.1', kind: ReleaseKind.PATCH }),
      release({ tag: '0.94.0' }),
      release({ tag: '0.93.0-hotfix.1', kind: ReleaseKind.HOTFIX }),
    ];
    const tagsFor = ({ target }: { target: string }) =>
      upgradesUtils
        .releasesInRange({
          report: buildReport({ releases, runningTag: '0.93.0', target }),
        })
        .map((r) => r.tag);

    expect(tagsFor({ target: '0.95.0' })).toEqual([
      '0.95.0',
      '0.94.1',
      '0.94.0',
    ]);
    expect(tagsFor({ target: '0.93.0-hotfix.1' })).toEqual([
      '0.93.0-hotfix.1',
    ]);
  });
});

describe('upgradesUtils.checkedAgo', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says just now under a minute, then the relative time', () => {
    const now = new Date('2026-12-08T09:00:30.000Z');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);

    expect(
      upgradesUtils.checkedAgo({ checkedAt: '2026-12-08T09:00:00.000Z', now }),
    ).toBe('just now');
    expect(
      upgradesUtils.checkedAgo({ checkedAt: '2026-12-08T09:00:30.000Z', now }),
    ).toBe('just now');
    expect(
      upgradesUtils.checkedAgo({ checkedAt: '2026-12-08T08:59:30.000Z', now }),
    ).toBe('1m ago');
  });
});

describe('upgradesUtils.isUpToDate and feedProblem', () => {
  it('says up to date only when nothing is newer and the feed is fresh', () => {
    expect(upgradesUtils.isUpToDate({ report: buildReport({ target: RUNNING }) })).toBe(true);
    expect(upgradesUtils.isUpToDate({ report: buildReport({ target: RUNNING, stale: true }) })).toBe(false);
    expect(upgradesUtils.isUpToDate({ report: buildReport({ target: '0.96.0' }) })).toBe(false);
  });

  it('names the feed problem from the feed status and freshness', () => {
    expect(upgradesUtils.feedProblem({ report: buildReport({}) })).toBeNull();
    expect(upgradesUtils.feedProblem({ report: buildReport({ stale: true }) })).toBe(FeedProblem.NOT_REACHED_SINCE);
    expect(upgradesUtils.feedProblem({ report: buildReport({ feedStatus: ReleaseFeedStatus.UNREACHABLE }) })).toBe(FeedProblem.NOT_REACHED_SINCE);
    expect(upgradesUtils.feedProblem({ report: buildReport({ fetchedAt: null, stale: true }) })).toBe(FeedProblem.NEVER_REACHED);
    expect(upgradesUtils.feedProblem({ report: buildReport({ feedStatus: ReleaseFeedStatus.SIGNATURE_INVALID }) })).toBe(FeedProblem.SIGNATURE_INVALID);
    expect(upgradesUtils.feedProblem({ report: buildReport({ feedStatus: ReleaseFeedStatus.UNVERIFIED }) })).toBe(FeedProblem.UNVERIFIED);
  });
});

describe('upgradesUtils.supportText', () => {
  it('lists versions, infra, feed, target and breaking change counts, with no URL or secret', () => {
    const report = buildReport({
      target: '0.96.0',
      items: [
        item({ itemId: 'a', impact: BreakingChangeImpact.FLOWS_FAIL }),
        item({ itemId: 'b', impact: BreakingChangeImpact.FLOWS_FAIL, status: UpgradeItemStatus.DONE }),
        item({ itemId: 'c' }),
      ],
    });
    const breakingChanges = upgradesUtils.breakingChangesForReview({ report, edition: BreakingChangeEdition.EE });

    const text = upgradesUtils.supportText({ report, breakingChanges, health: HEALTH, diagnostics: DIAGNOSTICS });

    expect(text.split('\n')).toEqual([
      `Running version: ${RUNNING}`,
      `Published image digest for ${RUNNING}: ${DIGEST}`,
      'Install method: kubernetes (detected)',
      'App version: 0.95.0',
      'App instances: 2 on 0.95.0',
      'Workers: 3, mismatched: 0.94.2',
      'Postgres: 16.4',
      'Redis: 7.2.5',
      'pgvector: 0.8.0',
      'Release feed: ok, fetched 2026-12-08T09:00:00.000Z',
      'Target: 0.96.0',
      'Breaking changes to review: blocks-upgrade 0, flows-fail 2, flows-may-fail 0, behavior-changes 0, feature-removed 0, no impact set 1',
      'Marked done or not applicable: 1',
    ]);
    expect(text).not.toMatch(/https?:|s3\.internal|secret/i);
  });

  it('writes unknown for anything health or diagnostics could not answer', () => {
    const text = upgradesUtils.supportText({ report: buildReport({ digest: null, installMethod: UpgradeInstallMethod.OTHER }), breakingChanges: [], health: null, diagnostics: null });

    expect(text).toContain(`Published image digest for ${RUNNING}: unknown`);
    expect(text).toContain('Install method: not detected');
    expect(text).toContain('Workers: unknown, mismatched: unknown');
    expect(text).toContain('Postgres: unknown');
  });
});

function openActionIds({ report }: { report: UpgradeReport }): string[] {
  const breakingChanges = upgradesUtils.breakingChangesForReview({
    report,
    edition: BreakingChangeEdition.EE,
  });
  return upgradesUtils
    .reportSections({ report, breakingChanges })
    .before.filter((row) => upgradesUtils.isOpenAction({ row }))
    .flatMap((row) =>
      row.kind === BeforeRowKind.MIGRATIONS ? [] : [row.item.itemId],
    );
}

function affected({
  itemId,
  impact,
  status,
}: {
  itemId: string;
  impact: BreakingChangeImpact;
  status?: UpgradeItemStatus;
}): UpgradeReportItem {
  return item({
    itemId,
    impact,
    status,
    reportStatus: UpgradeReportItemStatus.AFFECTED,
  });
}

function ids({ report }: { report: UpgradeReport }): string[] {
  return upgradesUtils.breakingChangesForReview({ report, edition: BreakingChangeEdition.EE }).map((breakingChange) => breakingChange.itemId);
}

function buildReport({
  runningTag = RUNNING,
  items = [],
  releases = [],
  target = RUNNING,
  installMethod = UpgradeInstallMethod.KUBERNETES,
  feedStatus = ReleaseFeedStatus.OK,
  fetchedAt = '2026-12-08T09:00:00.000Z',
  stale = false,
  digest = DIGEST,
}: {
  runningTag?: string;
  items?: UpgradeReportItem[];
  releases?: UpgradeReportRelease[];
  target?: string;
  installMethod?: UpgradeInstallMethod;
  feedStatus?: ReleaseFeedStatus;
  fetchedAt?: string | null;
  stale?: boolean;
  digest?: string | null;
}): UpgradeReport {
  return {
    runningTag,
    runningImageDigest: digest,
    latestTag: '0.96.0',
    hotfixTag: null,
    target,
    checkedAt: '2026-12-08T09:00:00.000Z',
    installMethod,
    feedStatus,
    feedFreshness: { fetchedAt, ageSeconds: fetchedAt === null ? null : 60, stale },
    items,
    releases,
  };
}

function item({
  itemId,
  release = '0.96.0',
  impact,
  affects = { editions: [BreakingChangeEdition.CE, BreakingChangeEdition.EE] },
  status,
  reportStatus = UpgradeReportItemStatus.REVIEW,
}: {
  itemId: string;
  release?: string;
  impact?: BreakingChangeImpact;
  affects?: UpgradeReportItem['affects'];
  status?: UpgradeItemStatus;
  reportStatus?: UpgradeReportItemStatus;
}): UpgradeReportItem {
  return {
    itemId,
    release,
    title: itemId,
    ...(impact ? { impact } : {}),
    affects,
    status: reportStatus,
    findings: [],
    ...(status
      ? {
          itemStatus: {
            itemId,
            status,
            note: null,
            matchCountAtChange: 0,
            statusChangedBy: null,
            statusChangedAt: '2026-12-08T09:00:00.000Z',
          },
        }
      : {}),
  };
}

function migrations({ release, breaking }: { release: string; breaking: string[] }): UpgradeReportItem {
  return {
    itemId: `built-in/migrations/${release}`,
    release,
    title: `${release} migrations`,
    ...(breaking.length > 0 ? { backupSuggested: true } : {}),
    status: breaking.length > 0 ? UpgradeReportItemStatus.AFFECTED : UpgradeReportItemStatus.PASS,
    migrations: { blocking: 2, background: 1, breaking },
    findings: [],
  };
}

function pieceMigrations({ groups }: { groups: UpgradePieceMoveGroup[] }): UpgradeReportItem {
  const blocks = groups.some((candidate) => !candidate.targetInCatalogue);
  return {
    itemId: 'built-in/piece-migrations',
    release: '0.96.0',
    title: 'Piece migrations',
    impact: blocks ? BreakingChangeImpact.BLOCKS_UPGRADE : BreakingChangeImpact.BEHAVIOR_CHANGES,
    status: groups.length === 0 ? UpgradeReportItemStatus.PASS : UpgradeReportItemStatus.AFFECTED,
    pieceMoves: { stepCount: 7, flowCount: 4, groups },
    findings: [],
  };
}

function group({ piece, from = '0.21.4', targetInCatalogue = true, pieceDisplayName }: { piece: string; from?: string; targetInCatalogue?: boolean; pieceDisplayName?: string }): UpgradePieceMoveGroup {
  return {
    piece,
    ...(pieceDisplayName ? { pieceDisplayName } : {}),
    from,
    to: '0.21.5',
    release: '0.96.0',
    targetInCatalogue,
    stepCount: 2,
    flowCount: 2,
    steps: [],
  };
}

function finding({ subject, level = UpgradeFindingLevel.AFFECTED }: { subject: UpgradeFinding['subject']; level?: UpgradeFindingLevel }): UpgradeFinding {
  return { itemId: 'breaking-change', checkId: 'check', level, subject, detail: 'detail' };
}

function release({ tag, kind = ReleaseKind.MINOR }: { tag: string; kind?: ReleaseKind }): UpgradeReportRelease {
  return { tag, kind, releasedAt: '2026-12-01T00:00:00.000Z', breakingChanges: [] };
}

const RUNNING = '0.95.0';
const SHEETS = '@activepieces/piece-google-sheets';
const DRIVE = '@activepieces/piece-google-drive';
const DIGEST = `sha256:${'c'.repeat(64)}`;

const HEALTH: GetSystemHealthChecksResponse = {
  latestVersion: '0.96.0',
  hotfixOnYourLine: null,
  releaseFeedStatus: ReleaseFeedStatus.OK,
  runningTag: RUNNING,
  appCpu: true,
  appRam: true,
  disk: true,
  workerCpu: true,
  workerRam: true,
  database: true,
  release: { current: '0.95.0', workers: { total: 3, versionMismatched: 1, mismatchedVersions: ['0.94.2'] } },
  backgroundMigrations: { pendingCount: 0, completedCount: 0, error: null, failedMigration: null },
};

const DIAGNOSTICS: GetDiagnosticsResponse = {
  database: { ok: true, latencyMs: 2 },
  redis: { ok: true, latencyMs: 1 },
  storage: { ok: true, latencyMs: null },
  config: {
    executionMode: 'SANDBOX_CODE_ONLY',
    fileStorageLocation: 'S3',
    sandboxMemoryLimitKb: null,
    s3SignedUrls: true,
    s3Endpoint: 'https://s3.internal.example.com',
    s3Region: 'eu-west-1',
    projectRateLimiterEnabled: null,
    defaultConcurrentJobsLimit: null,
  },
  versions: { postgres: '16.4', redis: '7.2.5', pgvector: '0.8.0' },
  apps: {
    count: 2,
    instances: [appInstance(), appInstance()],
  },
  workers: { count: 3, machines: [] },
};

function appInstance(): GetDiagnosticsResponse['apps']['instances'][number] {
  return {
    hostname: 'app-1',
    version: '0.95.0',
    cpuCores: 2,
    cpuUsagePercentage: 10,
    ramTotalBytes: 1,
    ramUsagePercentage: 10,
    diskPercentage: 10,
    eventLoopDelayMs: 1,
    updated: '2026-12-08T09:00:00.000Z',
  };
}
