import { isNil } from '@activepieces/core-utils';
import {
  AI_PIECE_NAME,
  isComponentVisible,
  isPieceVisible,
  PieceSet,
} from '@activepieces/shared';
import { t } from 'i18next';
import { EyeOffIcon } from 'lucide-react';
import { ReactNode } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { piecesHooks } from '../hooks/pieces-hooks';
import { pieceSelectorUtils } from '../utils/piece-selector-utils';

import { PieceIcon } from './piece-icon';

export const PieceSelectorAiActions = ({
  previewPieceSet,
}: {
  previewPieceSet: PieceSet | null;
}) => {
  const { pieceModel, isLoading, isError, isNotFound, refetch } =
    piecesHooks.usePiece({ name: AI_PIECE_NAME });

  if (isLoading) {
    return (
      <ActionsGrid>
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-31 w-full rounded-lg" />
        ))}
      </ActionsGrid>
    );
  }
  if (
    isNotFound ||
    (pieceModel && Object.keys(pieceModel.actions).length === 0)
  ) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-sm text-gray-11">
        {t('AI piece is not available for this platform')}
      </div>
    );
  }
  if (isError || isNil(pieceModel)) {
    return (
      <DataFetchErrorState
        entity={t('AI actions')}
        onRetry={refetch}
        className="flex-1"
      />
    );
  }

  const pieceBlocked =
    !isNil(previewPieceSet) &&
    !isPieceVisible({
      pieces: previewPieceSet.config.pieces,
      name: AI_PIECE_NAME,
    });

  return (
    <ActionsGrid>
      {Object.values(pieceModel.actions).map((action) => {
        const blocked =
          pieceBlocked ||
          !isComponentVisible({
            selected: previewPieceSet?.config.selectedActions[AI_PIECE_NAME],
            name: action.name,
          });
        return (
          <AiActionCard
            key={action.name}
            displayName={action.displayName}
            logoUrl={
              pieceSelectorUtils.getAiActionLogoUrl(action.name) ??
              pieceModel.logoUrl
            }
            blockedMessage={
              blocked
                ? t('Projects in {setName} can’t use {pieceName}.', {
                    setName: previewPieceSet?.name ?? '',
                    pieceName: action.displayName,
                  })
                : null
            }
          />
        );
      })}
    </ActionsGrid>
  );
};

const ActionsGrid = ({ children }: { children: ReactNode }) => (
  <div className="min-h-0 flex-1 overflow-y-auto p-4">
    <div className="grid grid-cols-3 gap-3">{children}</div>
  </div>
);

const AiActionCard = ({
  displayName,
  logoUrl,
  blockedMessage,
}: {
  displayName: string;
  logoUrl: string;
  blockedMessage: string | null;
}) => (
  <div
    data-testid="piece-selector-ai-action"
    className="relative flex h-31 flex-col items-center justify-center gap-3 rounded-lg border p-4"
  >
    <span
      className={cn(
        'flex transition-opacity duration-(--dur-fast) ease-(--ease-ap-out)',
        blockedMessage && 'opacity-40',
      )}
    >
      <PieceIcon
        logoUrl={logoUrl}
        displayName={displayName}
        showTooltip={false}
        size="lg"
      />
    </span>
    <span
      className={cn(
        'text-center text-sm leading-tight font-medium text-gray-12',
        blockedMessage && 'text-gray-11',
      )}
    >
      {displayName}
    </span>
    {blockedMessage && (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="absolute top-2 right-2 flex">
            <EyeOffIcon
              role="img"
              aria-label={blockedMessage}
              data-testid="piece-selector-ai-action-blocked"
              className="size-3.5 text-gray-11"
            />
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{blockedMessage}</TooltipContent>
      </Tooltip>
    )}
  </div>
);
