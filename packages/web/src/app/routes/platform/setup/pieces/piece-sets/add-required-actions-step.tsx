import { unique } from '@activepieces/core-utils';
import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { isPieceVisible, PieceSet, SuggestionType } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useDebounce } from 'use-debounce';

import { AdminEmpty } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { VirtualizedList } from '@/components/ui/virtualized-list';
import { PieceIcon, piecesHooks } from '@/features/pieces';
import { cn } from '@/lib/utils';

export function AddRequiredActionsStep({
  pieceSet,
  requiredActions,
  onBack,
  onAdd,
}: {
  pieceSet: PieceSet;
  requiredActions: Record<string, string[]>;
  onBack: () => void;
  onAdd: (picked: Record<string, string[]>) => void;
}) {
  const [search, setSearch] = useState('');
  const [expandedPieceNames, setExpandedPieceNames] = useState<string[]>([]);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const { pieces, isLoading, isError, refetch } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const piecesInSet = (pieces ?? []).filter(
    (piece) =>
      piece.actions > 0 &&
      isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
  );
  const query = search.trim().toLowerCase();
  const [debouncedQuery] = useDebounce(query, 300);
  const {
    pieces: piecesWithMatchingActions,
    isLoading: isLoadingActionMatches,
  } = piecesHooks.usePieces({
    searchQuery: debouncedQuery,
    suggestionType: SuggestionType.ACTION,
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
    enabled: debouncedQuery !== '',
    keepPreviousResults: true,
  });
  const matchingActionNames = new Map(
    (query === '' ? [] : piecesWithMatchingActions ?? []).map((piece) => [
      piece.name,
      (piece.suggestedActions ?? []).map((action) => action.name),
    ]),
  );
  const pieceNameMatches = (piece: PieceMetadataModelSummary) =>
    piece.displayName.toLowerCase().includes(query);
  const shownPieces = piecesInSet.filter(
    (piece) =>
      query === '' ||
      pieceNameMatches(piece) ||
      expandedPieceNames.includes(piece.name) ||
      (matchingActionNames.get(piece.name) ?? []).length > 0,
  );
  const isSearchingActions =
    query !== debouncedQuery || (query !== '' && isLoadingActionMatches);
  const pickedCount = Object.values(picked).flat().length;

  const toggleExpanded = (pieceName: string) =>
    setExpandedPieceNames((current) =>
      current.includes(pieceName)
        ? current.filter((name) => name !== pieceName)
        : [...current, pieceName],
    );

  const togglePicked = ({
    pieceName,
    actionName,
  }: {
    pieceName: string;
    actionName: string;
  }) =>
    setPicked((current) => {
      const actionNames = current[pieceName] ?? [];
      return {
        ...current,
        [pieceName]: actionNames.includes(actionName)
          ? actionNames.filter((name) => name !== actionName)
          : unique([...actionNames, actionName]),
      };
    });

  return (
    <>
      <SheetHeader className="shrink-0 flex-row items-center gap-3.5 space-y-0 px-6 pb-6 pr-12 pt-6">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          aria-label={t('Back')}
          onClick={onBack}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <div className="flex min-w-0 flex-col gap-0.5">
          <SheetTitle className="text-lg">
            {t('Add a required action')}
          </SheetTitle>
          <SheetDescription className="truncate">
            {isLoading
              ? pieceSet.name
              : t('fromPiecesInSet', {
                  count: piecesInSet.length,
                  setName: pieceSet.name,
                })}
          </SheetDescription>
        </div>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 pb-6">
        <div className="flex shrink-0">
          <SearchInput
            value={search}
            placeholder={t('Search actions')}
            onChange={setSearch}
          />
        </div>
        {isLoading || (shownPieces.length === 0 && isSearchingActions) ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-6 animate-spin text-gray-11" />
          </div>
        ) : isError ? (
          <DataFetchErrorState entity={t('pieces')} onRetry={refetch} />
        ) : shownPieces.length === 0 ? (
          <AdminEmpty
            title={t('No pieces found')}
            description={query === '' ? undefined : t('Check the spelling.')}
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border">
            <VirtualizedList
              items={shownPieces}
              estimateSize={50}
              getItemKey={(index) => shownPieces[index].name}
              renderItem={(piece, index) => {
                const isExpanded = expandedPieceNames.includes(piece.name);
                return (
                  <div className={cn('flex flex-col', index > 0 && 'border-t')}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(piece.name)}
                      className={cn(
                        'flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-2',
                        isExpanded && 'bg-gray-2',
                      )}
                    >
                      <PieceIcon
                        size="xs"
                        border={false}
                        displayName={piece.displayName}
                        logoUrl={piece.logoUrl}
                        showTooltip={false}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {piece.displayName}
                      </span>
                      <span className="shrink-0 text-xs text-gray-11">
                        {t(
                          '{count, plural, one {# action} other {# actions}}',
                          {
                            count: piece.actions,
                          },
                        )}
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="size-4 shrink-0 text-gray-9" />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 text-gray-9" />
                      )}
                    </button>
                    {isExpanded && (
                      <PieceActionsList
                        pieceName={piece.name}
                        actionQuery={pieceNameMatches(piece) ? '' : query}
                        matchingActionNames={
                          matchingActionNames.get(piece.name) ?? []
                        }
                        selectedActionsInSet={
                          pieceSet.config.selectedActions[piece.name]
                        }
                        requiredActionNames={requiredActions[piece.name] ?? []}
                        pickedActionNames={picked[piece.name] ?? []}
                        onToggle={(actionName) =>
                          togglePicked({ pieceName: piece.name, actionName })
                        }
                      />
                    )}
                  </div>
                );
              }}
            />
          </div>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          disabled={pickedCount === 0}
          onClick={() => onAdd(picked)}
        >
          {t('addActionsCount', { count: pickedCount })}
        </Button>
      </div>
    </>
  );
}

function PieceActionsList({
  pieceName,
  actionQuery,
  matchingActionNames,
  selectedActionsInSet,
  requiredActionNames,
  pickedActionNames,
  onToggle,
}: {
  pieceName: string;
  actionQuery: string;
  matchingActionNames: string[];
  selectedActionsInSet: string[] | undefined;
  requiredActionNames: string[];
  pickedActionNames: string[];
  onToggle: (actionName: string) => void;
}) {
  const { pieceModel, isLoading } = piecesHooks.usePiece({ name: pieceName });
  if (isLoading) {
    return (
      <div className="flex justify-center border-t py-4">
        <Loader2 className="size-5 animate-spin text-gray-11" />
      </div>
    );
  }
  const actions = Object.values(pieceModel?.actions ?? {}).filter(
    (action) =>
      action.displayName.toLowerCase().includes(actionQuery) ||
      matchingActionNames.includes(action.name),
  );
  if (actions.length === 0) {
    return (
      <div className="border-t py-3 pl-12 pr-4 text-sm text-gray-11">
        {t('No actions found')}
      </div>
    );
  }
  return (
    <div className="flex flex-col divide-y border-t">
      {actions.map((action) => {
        const isRequired = requiredActionNames.includes(action.name);
        const isPicked = pickedActionNames.includes(action.name);
        const isOffInSet =
          selectedActionsInSet !== undefined &&
          !selectedActionsInSet.includes(action.name);
        return (
          <label
            key={action.name}
            className={cn(
              'flex cursor-pointer items-center gap-3 py-2.5 pl-12 pr-4',
              isPicked && 'bg-accent-3',
              isRequired && 'cursor-default',
            )}
          >
            <Checkbox
              checked={isRequired || isPicked}
              disabled={isRequired}
              onCheckedChange={() => onToggle(action.name)}
            />
            <span className="min-w-0 flex-1 text-sm">{action.displayName}</span>
            {isOffInSet && (
              <Badge variant="secondary">{t('Off in this set')}</Badge>
            )}
          </label>
        );
      })}
    </div>
  );
}
