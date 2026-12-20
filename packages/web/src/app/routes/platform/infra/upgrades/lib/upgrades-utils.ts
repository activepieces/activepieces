import {
  BreakingChangeEdition,
  BreakingChangeImpact,
  BreakingChangeInstallMethod,
  GetDiagnosticsResponse,
  GetSystemHealthChecksResponse,
  isNil,
  ReleaseFeedStatus,
  ReleaseKind,
  releaseVersion,
  unique,
  UpgradeInstallMethod,
  UpgradeReport,
  UpgradeReportItem,
  UpgradeReportRelease,
} from '@activepieces/shared';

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
  return report.releases.filter(
    (release) =>
      releaseVersion.compare({ a: release.tag, b: report.target }) <= 0 &&
      (release.kind !== ReleaseKind.RC || release.tag === report.target),
  );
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

export const upgradesUtils = {
  breakingChangesForReview,
  whatYouNeedToDo,
  releasesInRange,
  isUpToDate,
  feedProblem,
  supportText,
  githubReleaseUrl,
  itemElementId,
};
