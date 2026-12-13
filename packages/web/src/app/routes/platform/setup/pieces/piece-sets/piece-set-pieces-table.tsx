import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import {
  isPieceVisible,
  partition,
  PieceSet,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  Ban,
  LucideIcon,
  Package,
  Plus,
  SearchX,
  SlidersHorizontal,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  AdminEmpty,
  adminSurface,
  SettingsPanel,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { DataTableBulkActions } from '@/components/custom/data-table/data-table-bulk-actions';
import { SearchInput } from '@/components/custom/search-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { pieceSetMutations } from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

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
  const [addDialog, setAddDialog] = useState({ open: false, blocking: false });
  const [managingPieceName, setManagingPieceName] = useState<string | null>(
    null,
  );
  const [requestToConfirm, setRequestToConfirm] =
    useState<UpdatePieceSetRequestBody | null>(null);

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

  const groups = useMemo(
    () => groupPieces({ pieceSet, pieces: pieces ?? [] }),
    [pieceSet, pieces],
  );

  const tabs: { value: PieceSetTab; label: string; icon: LucideIcon }[] = [
    { value: 'allowed', label: t('Allowed'), icon: Package },
    { value: 'limited', label: t('Limited actions'), icon: SlidersHorizontal },
    { value: 'blocked', label: t('Blocked'), icon: Ban },
  ];

  const managingPieceDisplayName =
    pieces?.find((piece) => piece.name === managingPieceName)?.displayName ??
    managingPieceName ??
    '';

  return (
    <div className="flex flex-col gap-4">
      {isError ? (
        <SettingsPanel>
          <DataFetchErrorState entity={t('pieces')} onRetry={refetch} />
        </SettingsPanel>
      ) : isLoading || !pieces ? (
        <PiecesSkeleton />
      ) : (
        <Tabs
          defaultValue="allowed"
          className={cn(adminSurface.card, 'flex flex-col overflow-hidden')}
        >
          <TabsList
            variant="outline"
            className="w-full justify-start gap-5 border-b border-gray-6 px-4"
          >
            {tabs.map((tab) => (
              <TabsTrigger
                key={tab.value}
                variant="outline"
                value={tab.value}
                data-testid={`piece-set-tab-${tab.value}`}
                className="h-12 gap-2 px-0.5 text-gray-11"
              >
                <tab.icon className="size-4" />
                {tab.label}
                <span className="text-xs text-gray-11">
                  {groups[tab.value].length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map((tab) => (
            <TabsContent key={tab.value} value={tab.value} className="mt-0">
              <PiecesTab
                tab={tab.value}
                pieces={groups[tab.value]}
                pieceSet={pieceSet}
                search={search}
                onSearchChange={setSearch}
                onOpen={setManagingPieceName}
                onAdd={() =>
                  setAddDialog({
                    open: true,
                    blocking: tab.value === 'blocked',
                  })
                }
                onBlock={(pieceName) =>
                  setIncluded({ pieceName, included: false })
                }
                onUnblock={(pieceName) =>
                  setIncluded({ pieceName, included: true })
                }
              />
            </TabsContent>
          ))}
        </Tabs>
      )}

      <AddPiecesDialog
        pieceSet={pieceSet}
        open={addDialog.open}
        blocking={addDialog.blocking}
        onOpenChange={(open) => setAddDialog((prev) => ({ ...prev, open }))}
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

function PiecesTab({
  tab,
  pieces,
  pieceSet,
  search,
  onSearchChange,
  onOpen,
  onAdd,
  onBlock,
  onUnblock,
}: PiecesTabProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const blocking = tab === 'blocked';
  const visible = useMemo(
    () => pieces.filter((piece) => matchesSearch({ piece, search })),
    [pieces, search],
  );
  const shown = visible.slice(0, limit);
  const selectedPieces = pieces.filter((piece) =>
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

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-2.5 px-4 py-3">
        <div className="flex items-center gap-3">
          <SearchInput
            value={search}
            onChange={onSearchChange}
            placeholder={t('Search {count} pieces', { count: pieces.length })}
            data-testid="piece-set-pieces-search"
          />
          {tab !== 'limited' && (
            <Button
              {...adminControl(
                blocking
                  ? AdminControl.PIECE_SETS_EXCLUDE_RUN
                  : AdminControl.PIECE_SETS_INCLUDE_RUN,
              )}
              data-testid="piece-set-add-pieces"
              className="shrink-0"
              onClick={onAdd}
            >
              <Plus className="size-4" />
              {blocking ? t('Block a piece') : t('Allow pieces')}
            </Button>
          )}
        </div>
        {!blocking && pieces.length > 0 && (
          <p className="text-sm text-gray-11">
            {t(
              'Click a piece to choose which of its actions and triggers builders can use.',
            )}
          </p>
        )}
      </div>

      {pieces.length === 0 ? (
        <EmptyTab tab={tab} onAdd={onAdd} />
      ) : visible.length === 0 ? (
        <NoSearchResults />
      ) : (
        <div
          className={cn(
            'flex flex-col divide-y border-t border-gray-6',
            adminSurface.divider,
          )}
        >
          {shown.map((piece) =>
            blocking ? (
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
            ) : (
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
            ),
          )}
          {visible.length > shown.length && (
            <div className="flex items-center justify-between gap-3 bg-gray-2 px-4 py-2.5">
              <span className="text-sm text-gray-11">
                {t('Showing {shown} of {total} {label}', {
                  shown: shown.length,
                  total: visible.length,
                  label: t('pieces'),
                })}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLimit(limit + PAGE_SIZE)}
              >
                {t('Load more')}
              </Button>
            </div>
          )}
        </div>
      )}

      {!blocking && (
        <DataTableBulkActions
          selectedRows={selectedPieces}
          resetSelection={() => setSelectedNames(new Set())}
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
      )}
    </div>
  );
}

function EmptyTab({ tab, onAdd }: { tab: PieceSetTab; onAdd: () => void }) {
  switch (tab) {
    case 'allowed':
      return (
        <AdminEmpty
          framed={false}
          className="border-t border-gray-6"
          icon={<Package />}
          title={t('No pieces in this set yet')}
          description={t('Add the pieces projects in this set can use.')}
          action={
            <Button variant="outline" onClick={onAdd}>
              <Plus className="size-4" />
              {t('Allow pieces')}
            </Button>
          }
        />
      );
    case 'limited':
      return (
        <AdminEmpty
          framed={false}
          className="border-t border-gray-6"
          icon={<SlidersHorizontal />}
          title={t('No pieces with limited actions')}
          description={t(
            'Open an allowed piece to choose which of its actions builders can use.',
          )}
        />
      );
    case 'blocked':
      return (
        <AdminEmpty
          framed={false}
          className="border-t border-gray-6"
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
      );
  }
}

function NoSearchResults() {
  return (
    <AdminEmpty
      framed={false}
      className="border-t border-gray-6"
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

function groupPieces({
  pieceSet,
  pieces,
}: {
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[];
}): Record<PieceSetTab, PieceMetadataModelSummary[]> {
  const [allowed, blocked] = partition(pieces, (piece) =>
    isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
  );
  const limited = allowed.filter(
    (piece) =>
      pieceSetInclusionUtils.summarizeComponents({ pieceSet, piece }).limited ||
      pieceSetInclusionUtils.hasRequiredActions({
        pieceSet,
        pieceName: piece.name,
      }),
  );
  return { allowed, limited, blocked };
}

const PAGE_SIZE = 50;

type PieceSetTab = 'allowed' | 'limited' | 'blocked';

type PiecesTabProps = {
  tab: PieceSetTab;
  pieces: PieceMetadataModelSummary[];
  pieceSet: PieceSet;
  search: string;
  onSearchChange: (search: string) => void;
  onOpen: (pieceName: string) => void;
  onAdd: () => void;
  onBlock: (pieceName: string) => void;
  onUnblock: (pieceName: string) => void;
};
