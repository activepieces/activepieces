import {
  PieceUpgradeRunSummary,
  PieceUpgradeRunType,
} from '@activepieces/shared';
import { t } from 'i18next';

function runTitle(run: PieceUpgradeRunSummary): string {
  return run.type === PieceUpgradeRunType.REVERT
    ? t('Revert of the upgrade to {version}', { version: run.targetVersion })
    : t('Upgrade to {version}', { version: run.targetVersion });
}

function revertTitle(run: PieceUpgradeRunSummary): string {
  return t('Revert the upgrade to {version}?', { version: run.targetVersion });
}

function runCountParts(run: PieceUpgradeRunSummary): RunCountPart[] {
  const changed =
    run.type === PieceUpgradeRunType.REVERT
      ? t('{count} reverted', { count: run.upgraded })
      : t('{count} upgraded', { count: run.upgraded });
  const parts: RunCountPart[] = [
    { key: 'changed', count: run.upgraded, text: changed, failed: false },
    {
      key: 'skipped',
      count: run.skipped,
      text: t('{count} skipped', { count: run.skipped }),
      failed: false,
    },
    {
      key: 'failed',
      count: run.failed,
      text: t('{count} failed', { count: run.failed }),
      failed: true,
    },
  ];
  return parts.filter((part) => part.count > 0);
}

function versionChange({ from, to }: { from: string[]; to: string[] }): string {
  return `${[...new Set(from)].join(', ')} → ${[...new Set(to)].join(', ')}`;
}

function upgradePagePath({
  pieceName,
  tab,
}: {
  pieceName: string;
  tab?: 'history';
}): string {
  const base = `/platform/pieces/${encodeURIComponent(pieceName)}/upgrade`;
  return tab ? `${base}?tab=${tab}` : base;
}

function runPagePath({
  pieceName,
  runId,
}: {
  pieceName: string;
  runId: string;
}): string {
  return `${upgradePagePath({ pieceName })}/runs/${runId}`;
}

export const pieceUpgradeRunUtils = {
  runTitle,
  revertTitle,
  runCountParts,
  versionChange,
  upgradePagePath,
  runPagePath,
};

type RunCountPart = {
  key: string;
  count: number;
  text: string;
  failed: boolean;
};
