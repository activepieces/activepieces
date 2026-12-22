import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { PieceIcon } from '@/features/pieces';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';

export function PieceSetPieceRow({
  piece,
  pieceSet,
  leading,
  trailing,
  checked = false,
  onOpen,
}: PieceSetPieceRowProps) {
  const body = (
    <>
      <PieceIcon
        size="sm"
        border
        displayName={piece.displayName}
        logoUrl={piece.logoUrl}
        showTooltip={false}
      />
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <TextWithTooltip tooltipMessage={piece.displayName}>
          <span className="min-w-0 truncate text-sm font-medium text-gray-12">
            {piece.displayName}
          </span>
        </TextWithTooltip>
        {pieceSetInclusionUtils.hasRequiredActions({
          pieceSet,
          pieceName: piece.name,
        }) && <Badge variant="info">{t('Required action')}</Badge>}
      </span>
      {onOpen && (
        <>
          <span
            className={cn(
              'shrink-0 text-sm',
              pieceSetInclusionUtils.summarizeComponents({ pieceSet, piece })
                .limited
                ? 'font-medium text-warning-11'
                : 'text-gray-11',
            )}
          >
            <ComponentsSummaryText piece={piece} pieceSet={pieceSet} />
          </span>
          <ChevronRight className="size-4 shrink-0 text-gray-11" />
        </>
      )}
    </>
  );
  return (
    <div
      data-testid="piece-set-piece-row"
      data-piece-name={piece.name}
      className={cn(
        'flex min-h-15 items-center gap-3 px-4',
        onOpen && 'hover:bg-gray-3/50',
        checked && 'bg-gray-3 hover:bg-gray-3',
      )}
    >
      {leading}
      {onOpen ? (
        <button
          {...adminControl(AdminControl.PIECE_SETS_COMPONENTS_OPEN)}
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch py-3 text-left outline-none focus-visible:underline"
        >
          {body}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3 py-3">
          {body}
        </div>
      )}
      {trailing}
    </div>
  );
}

function ComponentsSummaryText({
  piece,
  pieceSet,
}: {
  piece: PieceMetadataModelSummary;
  pieceSet: PieceSet;
}) {
  const { selected, total, limited } =
    pieceSetInclusionUtils.summarizeComponents({ pieceSet, piece });
  if (!limited) {
    return <>{t('All actions & triggers')}</>;
  }
  return (
    <>{t('{selected} of {total} actions & triggers', { selected, total })}</>
  );
}

type PieceSetPieceRowProps = {
  piece: PieceMetadataModelSummary;
  pieceSet: PieceSet;
  leading?: ReactNode;
  trailing?: ReactNode;
  checked?: boolean;
  onOpen?: () => void;
};
