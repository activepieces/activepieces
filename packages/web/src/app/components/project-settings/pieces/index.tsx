import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { Trans } from 'react-i18next';
import { useDebounce } from 'use-debounce';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { LoadingSpinner } from '@/components/custom/spinner';
import { LockedFeatureRow } from '@/features/billing';
import { pieceSetQueries } from '@/features/piece-sets';
import { PieceIcon, piecesHooks } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { cn } from '@/lib/utils';

const PiecesSettings = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const [search, setSearch] = useState('');
  const [searchQuery] = useDebounce(search, 300);
  const { pieces, isLoading, isError, isPlaceholderData, refetch } =
    piecesHooks.usePieces({
      searchQuery,
      isTableQuery: true,
      keepPreviousResults: true,
    });
  const { data: pieceSet } = pieceSetQueries.useProjectPieceSet(project.id);

  return (
    <div className="flex flex-col gap-3 pb-6">
      <LockedFeatureRow
        unlocked={platform.plan.managePiecesEnabled}
        featureKey="PIECES"
        line={t('Choosing which pieces this project can use is locked.')}
      />
      {platform.plan.managePiecesEnabled && (
        <div className="flex items-center gap-2.5 rounded-lg bg-gray-3 px-4 py-2.5 text-[13px] text-gray-11">
          <Lock className="size-3.5 shrink-0" />
          {isNil(pieceSet) ? (
            t(
              "This project's pieces are controlled by a Piece Set. Contact a platform admin to change it.",
            )
          ) : (
            <span>
              <Trans
                i18nKey="Controlled by the piece set <b>{name}</b>. A platform admin can change it."
                values={{ name: pieceSet.name }}
                components={{
                  b: (
                    <b
                      data-testid="project-settings-piece-set"
                      className="font-semibold text-gray-12"
                    />
                  ),
                }}
              />
            </span>
          )}
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="w-65 max-md:w-auto max-md:flex-1">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('Search pieces')}
          />
        </div>
        <div className="flex-1 max-md:hidden" />
        {pieces && (
          <span
            className={cn(
              'text-[13px] text-gray-11 transition-opacity',
              isPlaceholderData && 'opacity-50',
            )}
          >
            {t('piecesCount', { count: pieces.length })}
          </span>
        )}
      </div>
      <div
        role="table"
        aria-label={t('Pieces')}
        aria-busy={isPlaceholderData}
        className={cn(
          'flex flex-col transition-opacity',
          isPlaceholderData && 'opacity-60',
        )}
      >
        <div
          role="row"
          className="sticky top-0 z-10 flex h-9 items-center gap-3 border-b border-gray-6 bg-panel text-[13px] text-gray-11 max-md:hidden"
        >
          <span role="columnheader" className="flex-1 pl-10.5">
            {t('Piece')}
          </span>
          <span role="columnheader" className="w-80">
            {t('Package')}
          </span>
          <span role="columnheader" className="w-20 text-right">
            {t('Version')}
          </span>
        </div>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <LoadingSpinner className="size-5" />
          </div>
        ) : isError ? (
          <DataFetchErrorState
            entity={t('pieces')}
            onRetry={refetch}
            variant="section"
          />
        ) : pieces?.length === 0 ? (
          <p className="py-10 text-center text-sm font-medium">
            {t('No pieces found')}
          </p>
        ) : (
          pieces?.map((piece) => (
            <div
              key={piece.name}
              role="row"
              className="flex min-h-12 items-center gap-3 border-b border-gray-5 py-2"
            >
              <div aria-hidden className="shrink-0">
                <PieceIcon
                  size="sm"
                  border={false}
                  displayName={piece.displayName}
                  logoUrl={piece.logoUrl}
                  showTooltip={false}
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-3">
                <span role="cell" className="min-w-0 flex-1 truncate text-sm">
                  {piece.displayName}
                </span>
                <span
                  role="cell"
                  className="flex min-w-0 gap-1 font-mono text-xs text-gray-11 md:w-80"
                >
                  <span className="truncate">{piece.name}</span>
                  <span className="shrink-0 md:hidden">· {piece.version}</span>
                </span>
              </div>
              <span
                role="cell"
                className="w-20 text-right font-mono text-xs text-gray-11 max-md:hidden"
              >
                {piece.version}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

PiecesSettings.displayName = 'PiecesSettings';
export { PiecesSettings };
