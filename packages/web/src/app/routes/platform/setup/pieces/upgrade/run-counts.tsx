import { PieceUpgradeRunSummary } from '@activepieces/shared';
import { t } from 'i18next';

import { cn } from '@/lib/utils';

import { pieceUpgradeRunUtils } from './piece-upgrade-run-utils';

export function RunCounts({ run }: RunCountsProps) {
  const parts = pieceUpgradeRunUtils.runCountParts(run);
  if (parts.length === 0) {
    return <span>{t('No flows')}</span>;
  }
  return (
    <span className="whitespace-nowrap">
      {parts.map((part, index) => (
        <span key={part.key} className={cn(part.failed && 'text-danger-11')}>
          {index > 0 && ' · '}
          {part.text}
        </span>
      ))}
    </span>
  );
}

type RunCountsProps = {
  run: PieceUpgradeRunSummary;
};
