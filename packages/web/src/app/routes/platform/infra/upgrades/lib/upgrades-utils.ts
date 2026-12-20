import {
  BreakingChangeEdition,
  BreakingChangeImpact,
  BreakingChangeInstallMethod,
  BuiltInUpgradeCheckId,
  GetDiagnosticsResponse,
  GetSystemHealthChecksResponse,
  isNil,
  ReleaseFeedStatus,
  ReleaseKind,
  releaseVersion,
  unique,
  UpgradeFinding,
  UpgradeFindingLevel,
  UpgradeInstallMethod,
  UpgradeItemStatusRecord,
  UpgradePieceMoves,
  UpgradeReport,
  UpgradeReportItem,
  UpgradeReportItemStatus,
  UpgradeReportRelease,
} from '@activepieces/shared';
import { t } from 'i18next';

import { formatUtils } from '@/lib/format-utils';

function breakingChangesForReview({
  report,
  edition,
}: {
  report: UpgradeReport;
  edition: BreakingChangeEdition;
}): UpgradeReportItem[] {
  return report.items
    .filter((item) => !item.itemId.startsWith(BUILT_IN_PREFIX))
    .filter((item) =>
      affectsInstance({ item, edition, installMethod: report.installMethod }),
    )
    .sort(
      (a, b) =>
        Number(!isNil(a.itemStatus)) - Number(!isNil(b.itemStatus)) ||
        impactRank({ impact: a.impact }) - impactRank({ impact: b.impact }) ||
        releaseVersion.compare({ a: a.release, b: b.release }) ||
        a.title.localeCompare(b.title),
    );
}

function reportSections({
  report,
  breakingChanges,
}: {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
}): ReportSections {
  const migrations = report.items
    .filter((item) => item.itemId.startsWith(BuiltInUpgradeCheckId.MIGRATIONS))
    .sort((a, b) => releaseVersion.compare({ a: a.release, b: b.release }));
  const statementTimeout = report.items.find(
    (item) => item.itemId === BuiltInUpgradeCheckId.STATEMENT_TIMEOUT,
  );
  const pieceMigrations = report.items.find(
    (item) => item.itemId === BuiltInUpgradeCheckId.PIECE_MIGRATIONS,
  );
  const before: BeforeRow[] = [
    ...breakingChanges
      .filter(
        (breakingChange) =>
          breakingChange.status === UpgradeReportItemStatus.AFFECTED,
      )
      .map((item) => ({ kind: BeforeRowKind.BREAKING_CHANGE as const, item })),
    ...(migrations.length > 0
      ? [{ kind: BeforeRowKind.MIGRATIONS as const, items: migrations }]
      : []),
    ...(isNil(statementTimeout)
      ? []
      : [
          {
            kind: BeforeRowKind.STATEMENT_TIMEOUT as const,
            item: statementTimeout,
          },
        ]),
    ...(isNil(pieceMigrations)
      ? []
      : [
          {
            kind: BeforeRowKind.PIECE_MIGRATIONS as const,
            item: pieceMigrations,
          },
        ]),
  ];
  return {
    before: before.sort(
      (a, b) =>
        beforeRank({ row: a }) - beforeRank({ row: b }) ||
        releaseVersion.compare({
          a: beforeRelease({ row: a }),
          b: beforeRelease({ row: b }),
        }),
    ),
    review: breakingChanges.filter(
      (breakingChange) =>
        breakingChange.status === UpgradeReportItemStatus.REVIEW ||
        breakingChange.status === UpgradeReportItemStatus.ERROR,
    ),
    notFound: breakingChanges.filter(
      (breakingChange) =>
        breakingChange.status === UpgradeReportItemStatus.PASS,
    ),
  };
}

function beforeRowImpact({
  row,
}: {
  row: BeforeRow;
}): BreakingChangeImpact | undefined {
  switch (row.kind) {
    case BeforeRowKind.BREAKING_CHANGE:
      return row.item.impact;
    case BeforeRowKind.MIGRATIONS:
      return undefined;
    case BeforeRowKind.STATEMENT_TIMEOUT:
      return row.item.status === UpgradeReportItemStatus.PASS
        ? undefined
        : row.item.impact ?? BreakingChangeImpact.BLOCKS_UPGRADE;
    case BeforeRowKind.PIECE_MIGRATIONS:
      return row.item.status === UpgradeReportItemStatus.PASS
        ? undefined
        : row.item.impact ?? BreakingChangeImpact.BEHAVIOR_CHANGES;
  }
}

function rowItemStatus({
  row,
}: {
  row: BeforeRow;
}): UpgradeItemStatusRecord | undefined {
  switch (row.kind) {
    case BeforeRowKind.BREAKING_CHANGE:
    case BeforeRowKind.STATEMENT_TIMEOUT:
    case BeforeRowKind.PIECE_MIGRATIONS:
      return row.item.itemStatus;
    case BeforeRowKind.MIGRATIONS:
      return row.items.find((item) => !isNil(item.itemStatus))?.itemStatus;
  }
}

function isOpenAction({ row }: { row: BeforeRow }): boolean {
  const handled = !isNil(rowItemStatus({ row }));
  const impact = beforeRowImpact({ row });
  return !handled && !isNil(impact) && ACTION_IMPACTS.includes(impact);
}

function beforeRank({ row }: { row: BeforeRow }): number {
  const passed =
    (row.kind === BeforeRowKind.STATEMENT_TIMEOUT ||
      row.kind === BeforeRowKind.PIECE_MIGRATIONS) &&
    row.item.status === UpgradeReportItemStatus.PASS;
  const handled = !isNil(rowItemStatus({ row }));
  const group = passed || handled ? 1 : 0;
  return group * (IMPACT_ORDER.length + 1) + rowRank({ row });
}

function rowRank({ row }: { row: BeforeRow }): number {
  if (
    row.kind === BeforeRowKind.MIGRATIONS &&
    backupSuggested({ items: row.items })
  ) {
    return AFTER_ACTIONS_RANK;
  }
  return impactRank({ impact: beforeRowImpact({ row }) });
}

function backupSuggested({ items }: { items: UpgradeReportItem[] }): boolean {
  return items.some((item) => item.backupSuggested === true);
}

function beforeRelease({ row }: { row: BeforeRow }): string {
  return row.kind === BeforeRowKind.MIGRATIONS
    ? row.items[0].release
    : row.item.release;
}

function subjectSummary({
  findings,
}: {
  findings: UpgradeFinding[];
}): SubjectSummary {
  const affected = findings.filter(
    (finding) => finding.level === UpgradeFindingLevel.AFFECTED,
  );
  const countOf = (key: (finding: UpgradeFinding) => string | undefined) =>
    unique(affected.flatMap((finding) => key(finding) ?? [])).length;
  const envFindings = affected.filter(
    (finding) => !isNil(finding.subject.envVar),
  );
  return {
    flows: countOf((finding) => finding.subject.flowId),
    projects: countOf((finding) =>
      isNil(finding.subject.flowId) ? finding.subject.projectId : undefined,
    ),
    connections: countOf((finding) =>
      isNil(finding.subject.connectionId) && isNil(finding.subject.flowId)
        ? finding.subject.pieceName
        : finding.subject.connectionId,
    ),
    envOnApp: envFindings.some((finding) => isNil(finding.subject.workerId)),
    envOnWorkers: envFindings.some(
      (finding) => !isNil(finding.subject.workerId),
    ),
    settings: unique(
      affected.flatMap((finding) => finding.subject.setting ?? []),
    ),
    findings: affected.length,
  };
}

function cannotCheck({
  findings,
}: {
  findings: UpgradeFinding[];
}): UpgradeFinding[] {
  return findings.filter(
    (finding) =>
      finding.level === UpgradeFindingLevel.UNSUPPORTED &&
      Object.values(finding.subject).some((value) => !isNil(value)),
  );
}

function pieceMovesSummary({
  moves,
}: {
  moves: UpgradePieceMoves | undefined;
}): PieceMovesSummary {
  const groups = moves?.groups ?? [];
  return {
    steps: moves?.stepCount ?? 0,
    flows: moves?.flowCount ?? 0,
    pieces: unique(groups.map((group) => group.piece)).length,
    missingTargets: groups.filter((group) => !group.targetInCatalogue).length,
  };
}

function pieceName({
  group,
}: {
  group: UpgradePieceMoves['groups'][number];
}): string {
  return (
    group.pieceDisplayName ??
    group.piece.replace(/^@[^/]+\/piece-/, '').replace(/-/g, ' ')
  );
}

function goingBack({
  migrations,
}: {
  migrations: UpgradeReportItem[];
}): GoingBack {
  const breaking = migrations.flatMap(
    (item) => item.migrations?.breaking ?? [],
  );
  return {
    kind: breaking.length > 0 ? GoingBackKind.RESTORE : GoingBackKind.ROLLBACK,
    breaking,
  };
}

function flowPath({
  projectId,
  flowId,
}: {
  projectId: string;
  flowId: string;
}): string {
  return `/projects/${projectId}/flows/${flowId}`;
}

function projectPath({ projectId }: { projectId: string }): string {
  return `/projects/${projectId}/automations`;
}

function affectsInstance({
  item,
  edition,
  installMethod,
}: {
  item: UpgradeReportItem;
  edition: BreakingChangeEdition;
  installMethod: UpgradeInstallMethod;
}): boolean {
  if (isNil(item.affects)) {
    return true;
  }
  if (!item.affects.editions.includes(edition)) {
    return false;
  }
  const methods = BREAKING_CHANGE_METHODS_OF_INSTALL[installMethod];
  if (isNil(item.affects.installMethods) || isNil(methods)) {
    return true;
  }
  return item.affects.installMethods.some((method) => methods.includes(method));
}

function whatYouNeedToDo({ body }: { body: string }): string {
  const lines = headingLevels({ lines: body.split('\n') });
  const start = lines.findIndex(
    ({ line, level }) => level > 0 && WHAT_TO_DO_HEADING.test(line),
  );
  if (start === -1) {
    return body.trim();
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(
    ({ level }) => level > 0 && level <= lines[start].level,
  );
  return (end === -1 ? rest : rest.slice(0, end))
    .map(({ line }) => line)
    .join('\n')
    .trim();
}

function headingLevels({
  lines,
}: {
  lines: string[];
}): { line: string; level: number }[] {
  const fenceStates = lines.reduce<boolean[]>((states, line) => {
    const wasInFence = states.at(-1) ?? false;
    return [...states, CODE_FENCE.test(line) ? !wasInFence : wasInFence];
  }, []);
  return lines.map((line, index) => ({
    line,
    level:
      fenceStates[index] || CODE_FENCE.test(line)
        ? 0
        : /^(#{1,6})\s/.exec(line)?.[1].length ?? 0,
  }));
}

function releasesInRange({
  report,
}: {
  report: UpgradeReport;
}): UpgradeReportRelease[] {
  const runningLine = minorLine({ tag: report.runningTag });
  return report.releases.filter(
    (release) =>
      releaseVersion.compare({ a: release.tag, b: report.target }) <= 0 &&
      (release.tag === report.target ||
        (release.kind !== ReleaseKind.RC &&
          !(
            release.kind === ReleaseKind.HOTFIX &&
            minorLine({ tag: release.tag }) === runningLine
          ))),
  );
}

function minorLine({ tag }: { tag: string }): string {
  return tag.split('-')[0].split('.').slice(0, 2).join('.');
}

function checkedAgo({
  checkedAt,
  now = new Date(),
}: {
  checkedAt: string;
  now?: Date;
}): string {
  const checked = new Date(checkedAt);
  return now.getTime() - checked.getTime() < JUST_NOW_MS
    ? t('just now')
    : formatUtils.formatDateToAgo(checked);
}

function isUpToDate({ report }: { report: UpgradeReport }): boolean {
  return report.target === report.runningTag && !report.feedFreshness.stale;
}

function feedProblem({
  report,
}: {
  report: UpgradeReport;
}): FeedProblem | null {
  if (report.feedStatus === ReleaseFeedStatus.SIGNATURE_INVALID) {
    return FeedProblem.SIGNATURE_INVALID;
  }
  if (isNil(report.feedFreshness.fetchedAt)) {
    return FeedProblem.NEVER_REACHED;
  }
  if (
    report.feedFreshness.stale ||
    report.feedStatus === ReleaseFeedStatus.UNREACHABLE
  ) {
    return FeedProblem.NOT_REACHED_SINCE;
  }
  if (report.feedStatus === ReleaseFeedStatus.UNVERIFIED) {
    return FeedProblem.UNVERIFIED;
  }
  return null;
}

function supportText({
  report,
  breakingChanges,
  health,
  diagnostics,
}: {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
  health: GetSystemHealthChecksResponse | null;
  diagnostics: GetDiagnosticsResponse | null;
}): string {
  const countOf = ({ impact }: { impact?: BreakingChangeImpact }) =>
    breakingChanges.filter((breakingChange) => breakingChange.impact === impact)
      .length;
  const workers = health?.release.workers;
  const mismatched = isNil(workers)
    ? UNKNOWN
    : workers.mismatchedVersions.join(', ') || 'none';
  const lines: [string, string][] = [
    ['Running version', report.runningTag],
    [
      `Published image digest for ${report.runningTag}`,
      report.runningImageDigest ?? UNKNOWN,
    ],
    [
      'Install method',
      report.installMethod === UpgradeInstallMethod.OTHER
        ? 'not detected'
        : `${report.installMethod} (detected)`,
    ],
    ['App version', health?.release.current ?? UNKNOWN],
    [
      'App instances',
      `${diagnostics?.apps.count ?? UNKNOWN} on ${unique(
        diagnostics?.apps.instances.map((app) => app.version) ?? [],
      ).join(', ')}`,
    ],
    ['Workers', `${workers?.total ?? UNKNOWN}, mismatched: ${mismatched}`],
    ['Postgres', diagnostics?.versions.postgres ?? UNKNOWN],
    ['Redis', diagnostics?.versions.redis ?? UNKNOWN],
    ['pgvector', diagnostics?.versions.pgvector ?? UNKNOWN],
    [
      'Release feed',
      `${report.feedStatus}, fetched ${
        report.feedFreshness.fetchedAt ?? 'never'
      }`,
    ],
    ['Target', report.target],
    [
      'Breaking changes to review',
      IMPACT_ORDER.map((impact) => `${impact} ${countOf({ impact })}`)
        .concat(`no impact set ${countOf({})}`)
        .join(', '),
    ],
    [
      'Marked done or not applicable',
      String(
        breakingChanges.filter(
          (breakingChange) => !isNil(breakingChange.itemStatus),
        ).length,
      ),
    ],
  ];
  return lines.map(([label, value]) => `${label}: ${value}`).join('\n');
}

function impactRank({
  impact,
}: {
  impact: BreakingChangeImpact | undefined;
}): number {
  return isNil(impact) ? IMPACT_ORDER.length : IMPACT_ORDER.indexOf(impact);
}

function itemElementId({ itemId }: { itemId: string }): string {
  return `upgrade-item-${itemId.replace(/[^a-zA-Z0-9-]/g, '-')}`;
}

function githubReleaseUrl({ tag }: { tag: string }): string {
  return `${GITHUB_RELEASES_URL}/tag/${tag}`;
}

const BUILT_IN_PREFIX = 'built-in/';
const JUST_NOW_MS = 60_000;
const UNKNOWN = 'unknown';
const WHAT_TO_DO_HEADING = /^#{1,6}\s+What you need to do\s*$/i;
const CODE_FENCE = /^\s*(```|~~~)/;
const GITHUB_RELEASES_URL =
  'https://github.com/activepieces/activepieces/releases';

const IMPACT_ORDER: BreakingChangeImpact[] = [
  BreakingChangeImpact.BLOCKS_UPGRADE,
  BreakingChangeImpact.FLOWS_FAIL,
  BreakingChangeImpact.FLOWS_MAY_FAIL,
  BreakingChangeImpact.BEHAVIOR_CHANGES,
  BreakingChangeImpact.FEATURE_REMOVED,
];

const ACTION_IMPACTS: BreakingChangeImpact[] = [
  BreakingChangeImpact.BLOCKS_UPGRADE,
  BreakingChangeImpact.FLOWS_FAIL,
  BreakingChangeImpact.FLOWS_MAY_FAIL,
];

const AFTER_ACTIONS_RANK = ACTION_IMPACTS.length - 0.5;

const BREAKING_CHANGE_METHODS_OF_INSTALL: Record<
  UpgradeInstallMethod,
  BreakingChangeInstallMethod[] | null
> = {
  [UpgradeInstallMethod.KUBERNETES]: [
    BreakingChangeInstallMethod.KUBERNETES,
    BreakingChangeInstallMethod.HELM,
  ],
  [UpgradeInstallMethod.ECS]: [BreakingChangeInstallMethod.ECS],
  [UpgradeInstallMethod.COMPOSE]: [BreakingChangeInstallMethod.COMPOSE],
  [UpgradeInstallMethod.NOMAD]: [BreakingChangeInstallMethod.OTHER],
  [UpgradeInstallMethod.OTHER]: null,
};

export enum FeedProblem {
  SIGNATURE_INVALID = 'signature-invalid',
  NEVER_REACHED = 'never-reached',
  NOT_REACHED_SINCE = 'not-reached-since',
  UNVERIFIED = 'unverified',
}

export enum BeforeRowKind {
  BREAKING_CHANGE = 'breaking-change',
  MIGRATIONS = 'migrations',
  STATEMENT_TIMEOUT = 'statement-timeout',
  PIECE_MIGRATIONS = 'piece-migrations',
}

export enum GoingBackKind {
  RESTORE = 'restore',
  ROLLBACK = 'rollback',
}

export type BeforeRow =
  | { kind: BeforeRowKind.BREAKING_CHANGE; item: UpgradeReportItem }
  | { kind: BeforeRowKind.MIGRATIONS; items: UpgradeReportItem[] }
  | { kind: BeforeRowKind.STATEMENT_TIMEOUT; item: UpgradeReportItem }
  | { kind: BeforeRowKind.PIECE_MIGRATIONS; item: UpgradeReportItem };

export type ReportSections = {
  before: BeforeRow[];
  review: UpgradeReportItem[];
  notFound: UpgradeReportItem[];
};

export type SubjectSummary = {
  flows: number;
  projects: number;
  connections: number;
  envOnApp: boolean;
  envOnWorkers: boolean;
  settings: string[];
  findings: number;
};

export type PieceMovesSummary = {
  steps: number;
  flows: number;
  pieces: number;
  missingTargets: number;
};

export type GoingBack = {
  kind: GoingBackKind;
  breaking: string[];
};

export const upgradesUtils = {
  breakingChangesForReview,
  reportSections,
  beforeRowImpact,
  isOpenAction,
  rowItemStatus,
  backupSuggested,
  subjectSummary,
  cannotCheck,
  pieceMovesSummary,
  pieceName,
  goingBack,
  flowPath,
  projectPath,
  whatYouNeedToDo,
  releasesInRange,
  checkedAgo,
  isUpToDate,
  feedProblem,
  supportText,
  githubReleaseUrl,
  itemElementId,
};
