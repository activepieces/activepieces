import { partition } from '@activepieces/core-utils';
import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  isPieceVisible,
  PieceSelectionMode,
  PieceSet,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Ban, Package, Plus, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';

import { AdminEmpty, SettingsPanel } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataTableBulkActions } from '@/components/custom/data-table/data-table-bulk-actions';
import { SearchInput } from '@/components/custom/search-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetMutations } from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { AddPiecesDialog } from './add-pieces-dialog';
import { ConfirmExcludingRequiredActionsDialog } from './confirm-excluding-required-actions';
import { PieceActionsAndTriggersSheet } from './piece-actions-and-triggers-sheet';
import { BulkPieceSetActions } from './piece-set-bulk-actions';
import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';
import { PieceSetPieceRow } from './piece-set-piece-row';

export const PieceSetPieces = ({ pieceSet }: { pieceSet: PieceSet }) => {
  const {
    pieces,
    isLoading,
    isLoadingError: isError,
    refetch,
  } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const { mutate: updateSet } = pieceSetMutations.useUpdatePieceSet();
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [managingPieceName, setManagingPieceName] = useState<string | null>(
    null,
  );
  const [requestToConfirm, setRequestToConfirm] =
    useState<UpdatePieceSetRequestBody | null>(null);

  const allowOnlyListed =
    pieceSet.config.pieces.mode === PieceSelectionMode.EXCLUDE_ALL;

  const saveOrConfirm = (request: UpdatePieceSetRequestBody) => {
    if (
      pieceSetInclusionUtils.hasExcludedRequiredActions({ pieceSet, request })
    ) {
      setRequestToConfirm(request);
      return;
    }
    updateSet({ id: pieceSet.id, request });
  };

  const setIncluded = ({
    pieceName,
    included,
  }: {
    pieceName: string;
    included: boolean;
  }) =>
    saveOrConfirm({
      pieces: pieceSetInclusionUtils.setPiecesIncluded({
        pieces: pieceSet.config.pieces,
        pieceNames: [pieceName],
        included,
      }),
    });

  const allowedCount = useMemo(
    () =>
      (pieces ?? []).filter((piece) =>
        isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
      ).length,
    [pieces, pieceSet.config.pieces],
  );

  const managingPieceDisplayName =
    pieces?.find((piece) => piece.name === managingPieceName)?.displayName ??
    managingPieceName ??
    '';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={searchPlaceholder({
            pieces,
            allowOnlyListed,
            allowedCount,
          })}
          data-testid="piece-set-pieces-search"
        />
        <Button
          {...adminControl(
            allowOnlyListed
              ? AdminControl.PIECE_SETS_INCLUDE_RUN
              : AdminControl.PIECE_SETS_EXCLUDE_RUN,
          )}
          data-testid="piece-set-add-pieces"
          className="shrink-0"
          onClick={() => setAddOpen(true)}
        >
          <Plus className="size-4" />
          {allowOnlyListed ? t('Add pieces') : t('Block a piece')}
        </Button>
      </div>

      <PiecesBody
        pieceSet={pieceSet}
        pieces={pieces}
        isLoading={isLoading}
        isError={isError}
        onRetry={refetch}
        allowOnlyListed={allowOnlyListed}
        search={search}
        onOpen={setManagingPieceName}
        onAdd={() => setAddOpen(true)}
        onBlock={(pieceName) => setIncluded({ pieceName, included: false })}
        onUnblock={(pieceName) => setIncluded({ pieceName, included: true })}
      />

      <AddPiecesDialog
        pieceSet={pieceSet}
        open={addOpen}
        onOpenChange={setAddOpen}
      />
      {managingPieceName && (
        <PieceActionsAndTriggersSheet
          pieceName={managingPieceName}
          pieceDisplayName={managingPieceDisplayName}
          open={true}
          onOpenChange={(open) => {
            if (!open) setManagingPieceName(null);
          }}
          pieceSet={pieceSet}
        />
      )}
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
            updateSet({ id: pieceSet.id, request: requestToConfirm });
          }
          setRequestToConfirm(null);
        }}
        onCancel={() => setRequestToConfirm(null)}
      />
    </div>
  );
};

function PiecesBody({
  pieceSet,
  pieces,
  isLoading,
  isError,
  onRetry,
  allowOnlyListed,
  search,
  onOpen,
  onAdd,
  onBlock,
  onUnblock,
}: {
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  allowOnlyListed: boolean;
  search: string;
  onOpen: (pieceName: string) => void;
  onAdd: () => void;
  onBlock: (pieceName: string) => void;
  onUnblock: (pieceName: string) => void;
}) {
  if (isError) {
    return (
      <SettingsPanel>
        <DataFetchErrorState entity={t('pieces')} onRetry={onRetry} />
      </SettingsPanel>
    );
  }
  if (isLoading || !pieces) {
    return <PiecesSkeleton />;
  }
  if (allowOnlyListed) {
    return (
      <AllowedPiecesList
        pieceSet={pieceSet}
        pieces={pieces}
        search={search}
        onOpen={onOpen}
        onAdd={onAdd}
      />
    );
  }
  return (
    <BlockedAndLimitedPieces
      pieceSet={pieceSet}
      pieces={pieces}
      search={search}
      onOpen={onOpen}
      onAdd={onAdd}
      onBlock={onBlock}
      onUnblock={onUnblock}
    />
  );
}

function AllowedPiecesList({
  pieceSet,
  pieces,
  search,
  onOpen,
  onAdd,
}: {
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[];
  search: string;
  onOpen: (pieceName: string) => void;
  onAdd: () => void;
}) {
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const allowed = useMemo(
    () =>
      pieces.filter((piece) =>
        isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
      ),
    [pieces, pieceSet.config.pieces],
  );
  const visible = useMemo(
    () => allowed.filter((piece) => matchesSearch({ piece, search })),
    [allowed, search],
  );
  const selectedPieces = allowed.filter((piece) =>
    selectedNames.has(piece.name),
  );
  const toggle = (pieceName: string) =>
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(pieceName)) {
        next.delete(pieceName);
      } else {
        next.add(pieceName);
      }
      return next;
    });

  const resetSelection = () => setSelectedNames(new Set());

  if (allowed.length === 0) {
    return (
      <AdminEmpty
        icon={<Package />}
        title={t('No pieces in this set yet')}
        description={t('Add the pieces projects in this set can use.')}
        action={
          <Button variant="outline" onClick={onAdd}>
            <Plus className="size-4" />
            {t('Add pieces')}
          </Button>
        }
      />
    );
  }
  if (visible.length === 0) {
    return <NoSearchResults />;
  }

  return (
    <>
      <SettingsPanel flush>
        {visible.map((piece) => (
          <PieceSetPieceRow
            key={piece.name}
            piece={piece}
            pieceSet={pieceSet}
            selected={selectedNames.has(piece.name)}
            onOpen={() => onOpen(piece.name)}
            leading={
              <Checkbox
                {...adminControl(AdminControl.PIECE_SETS_PIECE_TOGGLE)}
                data-testid="piece-set-piece-toggle"
                aria-label={piece.displayName}
                checked={selectedNames.has(piece.name)}
                onCheckedChange={() => toggle(piece.name)}
              />
            }
          />
        ))}
      </SettingsPanel>
      <DataTableBulkActions
        selectedRows={selectedPieces}
        resetSelection={resetSelection}
        actions={[
          {
            render: (rows, reset) => (
              <BulkPieceSetActions
                pieceSet={pieceSet}
                selectedPieces={rows}
                resetSelection={reset}
              />
            ),
          },
        ]}
      />
    </>
  );
}

function BlockedAndLimitedPieces({
  pieceSet,
  pieces,
  search,
  onOpen,
  onAdd,
  onBlock,
  onUnblock,
}: {
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[];
  search: string;
  onOpen: (pieceName: string) => void;
  onAdd: () => void;
  onBlock: (pieceName: string) => void;
  onUnblock: (pieceName: string) => void;
}) {
  const { blocked, limited, otherAllowed } = useMemo(
    () => groupForAllExceptMode({ pieceSet, pieces }),
    [pieceSet, pieces],
  );
  const searching = search.trim() !== '';
  const visibleBlocked = blocked.filter((piece) =>
    matchesSearch({ piece, search }),
  );
  const visibleLimited = limited.filter((piece) =>
    matchesSearch({ piece, search }),
  );
  const visibleOtherAllowed = searching
    ? otherAllowed.filter((piece) => matchesSearch({ piece, search }))
    : [];

  if (
    searching &&
    visibleBlocked.length === 0 &&
    visibleLimited.length === 0 &&
    visibleOtherAllowed.length === 0
  ) {
    return <NoSearchResults />;
  }

  return (
    <div className="flex flex-col gap-6">
      {blocked.length === 0 && !searching ? (
        <AdminEmpty
          icon={<Ban />}
          title={t('No blocked pieces')}
          description={t('Projects in this set can use every piece.')}
          action={
            <Button variant="outline" onClick={onAdd}>
              <Plus className="size-4" />
              {t('Block a piece')}
            </Button>
          }
        />
      ) : (
        visibleBlocked.length > 0 && (
          <SettingsPanel
            flush
            title={t('Blocked pieces ({count})', {
              count: visibleBlocked.length,
            })}
          >
            {visibleBlocked.map((piece) => (
              <PieceSetPieceRow
                key={piece.name}
                piece={piece}
                pieceSet={pieceSet}
                trailing={
                  <Button
                    {...adminControl(AdminControl.PIECE_SETS_PIECE_TOGGLE)}
                    data-testid="piece-set-piece-toggle"
                    variant="link"
                    aria-label={t('Unblock {name}', {
                      name: piece.displayName,
                    })}
                    onClick={() => onUnblock(piece.name)}
                  >
                    {t('Unblock')}
                  </Button>
                }
              />
            ))}
          </SettingsPanel>
        )
      )}
      {visibleLimited.length > 0 && (
        <SettingsPanel
          flush
          title={t('Limited pieces ({count})', {
            count: visibleLimited.length,
          })}
          description={t(
            'Allowed pieces with limited actions or a required action.',
          )}
        >
          {visibleLimited.map((piece) => (
            <PieceSetPieceRow
              key={piece.name}
              piece={piece}
              pieceSet={pieceSet}
              onOpen={() => onOpen(piece.name)}
            />
          ))}
        </SettingsPanel>
      )}
      {visibleOtherAllowed.length > 0 && (
        <SettingsPanel
          flush
          title={t('Allowed pieces ({count})', {
            count: visibleOtherAllowed.length,
          })}
        >
          {visibleOtherAllowed.map((piece) => (
            <PieceSetPieceRow
              key={piece.name}
              piece={piece}
              pieceSet={pieceSet}
              onOpen={() => onOpen(piece.name)}
              trailing={
                <Button
                  {...adminControl(AdminControl.PIECE_SETS_PIECE_TOGGLE)}
                  variant="link"
                  aria-label={t('Block {name}', { name: piece.displayName })}
                  onClick={() => onBlock(piece.name)}
                >
                  {t('Block')}
                </Button>
              }
            />
          ))}
        </SettingsPanel>
      )}
    </div>
  );
}

function NoSearchResults() {
  return (
    <AdminEmpty
      icon={<SearchX />}
      title={t('No pieces found')}
      description={t('Check the spelling.')}
    />
  );
}

function PiecesSkeleton() {
  return (
    <SettingsPanel flush>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex h-15 items-center gap-3 px-4">
          <Skeleton className="size-4" />
          <Skeleton className="size-7.5" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="ml-auto h-4 w-20" />
        </div>
      ))}
    </SettingsPanel>
  );
}

function searchPlaceholder({
  pieces,
  allowOnlyListed,
  allowedCount,
}: {
  pieces: PieceMetadataModelSummary[] | undefined;
  allowOnlyListed: boolean;
  allowedCount: number;
}): string {
  if (!pieces) {
    return t('Search pieces');
  }
  if (!allowOnlyListed) {
    return t('Search all pieces');
  }
  return t('{count, plural, one {Search # piece} other {Search # pieces}}', {
    count: allowedCount,
  });
}

function matchesSearch({
  piece,
  search,
}: {
  piece: PieceMetadataModelSummary;
  search: string;
}): boolean {
  const query = search.trim().toLowerCase();
  if (query === '') return true;
  return (
    piece.displayName.toLowerCase().includes(query) ||
    piece.name.toLowerCase().includes(query)
  );
}

function groupForAllExceptMode({
  pieceSet,
  pieces,
}: {
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[];
}): {
  blocked: PieceMetadataModelSummary[];
  limited: PieceMetadataModelSummary[];
  otherAllowed: PieceMetadataModelSummary[];
} {
  const [allowed, blocked] = partition(pieces, (piece) =>
    isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
  );
  const [limited, otherAllowed] = partition(
    allowed,
    (piece) =>
      pieceSetInclusionUtils.summarizeComponents({ pieceSet, piece }).limited ||
      pieceSetInclusionUtils.hasRequiredActions({
        pieceSet,
        pieceName: piece.name,
      }),
  );
  return { blocked, limited, otherAllowed };
}
