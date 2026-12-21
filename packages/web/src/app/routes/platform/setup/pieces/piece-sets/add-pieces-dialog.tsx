import {
  ComponentSelection,
  isPieceVisible,
  PieceSelectionMode,
  PieceSet,
  tryCatch,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useMemo, useState } from 'react';

import { AdminEmpty } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { VirtualizedScrollArea } from '@/components/ui/virtualized-scroll-area';
import { pieceSetMutations } from '@/features/piece-sets';
import { PieceIcon, piecesHooks } from '@/features/pieces';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { ConfirmExcludingRequiredActionsDialog } from './confirm-excluding-required-actions';
import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';

export const AddPiecesDialog = ({
  pieceSet,
  open,
  onOpenChange,
}: AddPiecesDialogProps) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="add-pieces-dialog">
        <AddPiecesForm
          key={open ? 'open' : 'closed'}
          pieceSet={pieceSet}
          onOpenChange={onOpenChange}
        />
      </DialogContent>
    </Dialog>
  );
};
AddPiecesDialog.displayName = 'AddPiecesDialog';

function AddPiecesForm({
  pieceSet,
  onOpenChange,
}: {
  pieceSet: PieceSet;
  onOpenChange: (open: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [requestToConfirm, setRequestToConfirm] =
    useState<UpdatePieceSetRequestBody | null>(null);
  const isBlockMode =
    pieceSet.config.pieces.mode === PieceSelectionMode.INCLUDE_ALL;
  const { pieces, isLoading, isError, refetch } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const { mutateAsync: updateSet, isPending } =
    pieceSetMutations.useUpdatePieceSet();

  const candidates = useMemo<PieceCandidate[]>(
    () =>
      (pieces ?? [])
        .filter(
          (piece) =>
            isPieceVisible({
              pieces: pieceSet.config.pieces,
              name: piece.name,
            }) === isBlockMode,
        )
        .map((piece) => ({
          name: piece.name,
          displayName: piece.displayName,
          logoUrl: piece.logoUrl,
        })),
    [pieces, pieceSet.config.pieces, isBlockMode],
  );

  const visibleCandidates = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (query === '') return candidates;
    return candidates.filter(
      (piece) =>
        piece.displayName.toLowerCase().includes(query) ||
        piece.name.toLowerCase().includes(query),
    );
  }, [candidates, search]);

  const visibleNames = visibleCandidates.map((piece) => piece.name);
  const visibleSelectedCount = visibleNames.filter((name) =>
    selected.includes(name),
  ).length;
  const isSearchDisabled = isLoading || isError || candidates.length === 0;

  const togglePiece = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  };

  const toggleAllVisible = () => {
    setSelected((prev) =>
      pieceSetInclusionUtils.toggleAllVisible({
        checkedNames: prev,
        allNames: candidates.map((piece) => piece.name),
        visibleNames,
        requiredNames: [],
      }),
    );
  };

  const save = async (request: UpdatePieceSetRequestBody) => {
    setRequestToConfirm(null);
    const { error } = await tryCatch(() =>
      updateSet({ id: pieceSet.id, request }),
    );
    if (error) return;
    onOpenChange(false);
  };

  const handleSubmit = async () => {
    if (selected.length === 0) return;
    if (!isBlockMode) {
      await save(buildAddPiecesRequest({ pieceSet, pieceNames: selected }));
      return;
    }
    const request: UpdatePieceSetRequestBody = {
      pieces: pieceSetInclusionUtils.setPiecesIncluded({
        pieces: pieceSet.config.pieces,
        pieceNames: selected,
        included: false,
      }),
    };
    if (
      pieceSetInclusionUtils.hasExcludedRequiredActions({ pieceSet, request })
    ) {
      setRequestToConfirm(request);
      return;
    }
    await save(request);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {isBlockMode ? t('Block pieces') : t('Add pieces')}
        </DialogTitle>
        <DialogDescription>
          {isBlockMode
            ? t('Projects in this set can’t use blocked pieces.')
            : t('Added pieces get all actions. Limit actions per piece later.')}
        </DialogDescription>
      </DialogHeader>
      <div className="flex min-w-0 flex-col gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={
            isSearchDisabled
              ? t('Search pieces')
              : t('Search {count} pieces', { count: candidates.length })
          }
          data-testid="add-pieces-search"
          disabled={isSearchDisabled}
        />
        <CandidatesList
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          hasCandidates={candidates.length > 0}
          noCandidatesMessage={
            isBlockMode
              ? t('Every piece is already blocked in this set.')
              : t('Every piece is already in this set.')
          }
          visibleCandidates={visibleCandidates}
          selected={selected}
          visibleSelectedCount={visibleSelectedCount}
          onTogglePiece={togglePiece}
          onToggleAll={toggleAllVisible}
        />
      </div>
      <DialogFooter className="items-center sm:justify-between">
        <span className="text-sm text-gray-11">
          {selected.length > 0 &&
            t('{count} selected', { count: selected.length })}
        </span>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            {...adminControl(
              isBlockMode
                ? AdminControl.PIECE_SETS_EXCLUDE_RUN
                : AdminControl.PIECE_SETS_INCLUDE_RUN,
            )}
            data-testid="add-pieces-submit"
            type="button"
            disabled={selected.length === 0}
            loading={isPending}
            onClick={handleSubmit}
          >
            {formatSubmitLabel({ isBlockMode, count: selected.length })}
          </Button>
        </div>
      </DialogFooter>
      <ConfirmExcludingRequiredActionsDialog
        excludedRequiredActions={
          requestToConfirm
            ? pieceSetInclusionUtils.findExcludedRequiredActions({
                pieceSet,
                request: requestToConfirm,
              })
            : null
        }
        reason="removePieces"
        onConfirm={() => {
          if (requestToConfirm) {
            save(requestToConfirm).catch(() => undefined);
          }
        }}
        onCancel={() => setRequestToConfirm(null)}
      />
    </>
  );
}

function CandidatesList({
  isLoading,
  isError,
  onRetry,
  hasCandidates,
  noCandidatesMessage,
  visibleCandidates,
  selected,
  visibleSelectedCount,
  onTogglePiece,
  onToggleAll,
}: {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => unknown;
  hasCandidates: boolean;
  noCandidatesMessage: string;
  visibleCandidates: PieceCandidate[];
  selected: string[];
  visibleSelectedCount: number;
  onTogglePiece: (name: string) => void;
  onToggleAll: () => void;
}) {
  if (isError) {
    return <DataFetchErrorState entity={t('pieces')} onRetry={onRetry} />;
  }
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (!hasCandidates) {
    return <AdminEmpty title={noCandidatesMessage} />;
  }
  if (visibleCandidates.length === 0) {
    return <AdminEmpty title={t('No pieces found')} />;
  }
  const listHeight = Math.min(
    visibleCandidates.length * ROW_HEIGHT,
    MAX_LIST_HEIGHT,
  );
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border">
      <label className="flex h-10 shrink-0 cursor-pointer items-center gap-3 border-b bg-gray-2 px-3">
        <Checkbox
          checked={pieceSetInclusionUtils.determineSelectionCheckboxState({
            checkedCount: visibleSelectedCount,
            totalCount: visibleCandidates.length,
          })}
          onCheckedChange={onToggleAll}
          aria-label={t('Select all')}
        />
        <span className="text-sm text-gray-11">{t('Select all')}</span>
      </label>
      <div style={{ height: listHeight }}>
        <VirtualizedScrollArea
          items={visibleCandidates}
          estimateSize={() => ROW_HEIGHT}
          getItemKey={(index) => visibleCandidates[index].name}
          renderItem={(piece) => (
            <label
              data-testid={`add-pieces-row-${piece.name}`}
              className="flex h-full cursor-pointer items-center gap-3 border-b px-3"
            >
              <Checkbox
                checked={selected.includes(piece.name)}
                onCheckedChange={() => onTogglePiece(piece.name)}
              />
              <PieceIcon
                size="sm"
                border={true}
                displayName={piece.displayName}
                logoUrl={piece.logoUrl}
                showTooltip={false}
              />
              <TextWithTooltip tooltipMessage={piece.displayName}>
                <span className="min-w-0 truncate text-sm font-medium">
                  {piece.displayName}
                </span>
              </TextWithTooltip>
            </label>
          )}
        />
      </div>
    </div>
  );
}

function formatSubmitLabel({
  isBlockMode,
  count,
}: {
  isBlockMode: boolean;
  count: number;
}): string {
  if (count === 0) {
    return isBlockMode ? t('Block pieces') : t('Add pieces');
  }
  return isBlockMode
    ? t('blockPiecesCount', { count })
    : t('addPiecesCount', { count });
}

function buildAddPiecesRequest({
  pieceSet,
  pieceNames,
}: {
  pieceSet: PieceSet;
  pieceNames: string[];
}): UpdatePieceSetRequestBody {
  const allComponents: ComponentSelection = { mode: 'all' };
  const curatedActions = pieceNames.filter(
    (name) => name in pieceSet.config.selectedActions,
  );
  const curatedTriggers = pieceNames.filter(
    (name) => name in pieceSet.config.selectedTriggers,
  );
  return {
    pieces: pieceSetInclusionUtils.setPiecesIncluded({
      pieces: pieceSet.config.pieces,
      pieceNames,
      included: true,
    }),
    ...(curatedActions.length > 0 && {
      actions: Object.fromEntries(
        curatedActions.map((name) => [name, allComponents]),
      ),
    }),
    ...(curatedTriggers.length > 0 && {
      triggers: Object.fromEntries(
        curatedTriggers.map((name) => [name, allComponents]),
      ),
    }),
  };
}

const ROW_HEIGHT = 48;
const MAX_LIST_HEIGHT = 336;

type PieceCandidate = {
  name: string;
  displayName: string;
  logoUrl: string;
};

type AddPiecesDialogProps = {
  pieceSet: PieceSet;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};
