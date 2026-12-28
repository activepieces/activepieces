import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { PieceScope, PieceSet, PieceType } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { ChevronRight, Package, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';

import {
  AdminDataTable,
  AdminEmpty,
  AdminPage,
  AdminPageHeader,
  adminPageResources,
} from '@/app/components/admin';
import {
  CURSOR_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { SearchInput } from '@/components/custom/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LockedFeatureRow } from '@/features/billing';
import {
  InstallPieceDialog,
  pieceCacheUtils,
  PieceIcon,
  piecesHooks,
} from '@/features/pieces';
import { platformHooks } from '@/hooks/platform-hooks';

import { PieceConnectionsCount } from './piece-connections-count';
import { PiecesMoreMenu } from './pieces-more-menu';
import { piecesV5Queries, piecesV5Utils } from './pieces-v5-api';

export const PiecesListTab = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const isEnabled = platform.plan.managePiecesEnabled;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get(SEARCH_PARAM) ?? '';
  const [searchInput, setSearchInput] = useState(searchQuery);
  useEffect(() => {
    if (searchQuery === '') {
      setSearchInput('');
    }
  }, [searchQuery]);
  const {
    pieces,
    refetch: refetchPieces,
    isLoading,
    isLoadingError: isError,
  } = piecesHooks.usePieces({
    searchQuery,
    includeHidden: true,
    isTableQuery: true,
    keepPreviousResults: true,
  });
  const { pieces: allPieces } = piecesHooks.usePieces({
    searchQuery: '',
    includeHidden: true,
    isTableQuery: true,
  });
  const { data: connectionCounts, isError: connectionCountsFailed } =
    piecesV5Queries.useConnectionCounts();
  const { data: pieceSets } = piecesV5Queries.useAllPieceSets();

  const applySearch = useDebouncedCallback((value: string) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete(SEARCH_PARAM);
        params.delete(CURSOR_QUERY_PARAM);
        if (value.trim().length > 0) {
          params.set(SEARCH_PARAM, value.trim());
        }
        return params;
      },
      { replace: true },
    );
  }, SEARCH_DEBOUNCE_MS);

  const setSearch = (value: string) => {
    setSearchInput(value);
    applySearch(value);
  };

  const clearSearch = () => {
    setSearchInput('');
    applySearch('');
    applySearch.flush();
  };

  const columns: PieceColumn[] = useMemo(() => {
    const all: PieceColumn[] = [
      {
        accessorKey: 'displayName',
        size: 320,
        header: () => t('Piece'),
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-3">
            <PieceIcon
              size="sm"
              border={true}
              displayName={row.original.displayName}
              logoUrl={row.original.logoUrl}
              showTooltip={false}
            />
            <span className="truncate font-medium">
              {row.original.displayName}
            </span>
            {row.original.pieceType === PieceType.CUSTOM && (
              <Badge variant="outline">{t('Custom')}</Badge>
            )}
          </div>
        ),
      },
      {
        id: 'connections',
        size: 280,
        header: () => t('Connections'),
        cell: ({ row }) => (
          <PieceConnectionsCount
            count={connectionCounts?.get(row.original.name)}
            isLoading={
              connectionCounts === undefined && !connectionCountsFailed
            }
            isError={connectionCountsFailed}
          />
        ),
      },
      {
        id: 'availableTo',
        size: 300,
        header: () => t('Available to'),
        cell: ({ row }) => (
          <AvailableToCell sets={pieceSets} pieceName={row.original.name} />
        ),
      },
      {
        id: 'chevron',
        size: 48,
        header: () => null,
        cell: () => (
          <div className="flex justify-end">
            <ChevronRight className="size-4 shrink-0 text-gray-9" />
          </div>
        ),
      },
    ];
    const showAvailableTo = isEnabled && (pieceSets?.length ?? 0) >= 2;
    return all.filter(
      (column) => showAvailableTo || column.id !== 'availableTo',
    );
  }, [isEnabled, connectionCounts, connectionCountsFailed, pieceSets]);

  const noSearchResults =
    !isLoading && !isError && searchQuery !== '' && (pieces ?? []).length === 0;

  return (
    <AdminPage width="wide">
      <AdminPageHeader
        title={t('Pieces')}
        description={t('Every app your builders can use.')}
        resources={adminPageResources.pieces}
      >
        <InstallPieceDialog
          onInstallPiece={() => {
            pieceCacheUtils
              .invalidatePieceCaches(queryClient)
              .catch(() => undefined);
          }}
          scope={PieceScope.PLATFORM}
        />
        <PiecesMoreMenu />
      </AdminPageHeader>
      <LockedFeatureRow
        unlocked={isEnabled}
        featureKey="PIECES"
        line={t('Hiding pieces from your users is locked.')}
      />
      <div className="flex flex-col">
        <div className="w-full max-w-72 pb-4">
          <SearchInput
            value={searchInput}
            onChange={setSearch}
            placeholder={
              allPieces
                ? t('Search {count} pieces', { count: allPieces.length })
                : t('Search pieces')
            }
          />
        </div>
        {noSearchResults ? (
          <AdminEmpty
            icon={<Search />}
            title={t('No pieces match "{query}"', { query: searchQuery })}
            description={
              platform.plan.customPiecesEnabled
                ? t('Check the spelling, or install your own piece.')
                : t('Check the spelling.')
            }
            action={
              <Button variant="outline" size="sm" onClick={clearSearch}>
                {t('Clear search')}
              </Button>
            }
          />
        ) : (
          <AdminDataTable
            emptyStateTextTitle={t('No pieces found')}
            emptyStateTextDescription={t(
              'Start by installing pieces that you want to use in your automations',
            )}
            emptyStateIcon={<Package />}
            columns={columns}
            page={{
              data: pieces ?? [],
              next: null,
              previous: null,
            }}
            getRowId={(piece) => piece.name}
            onRowClick={(row, newWindow) => {
              const to = piecesV5Utils.pieceRoute(row.name);
              if (newWindow) {
                window.open(to, '_blank');
              } else {
                navigate(to);
              }
            }}
            isLoading={isLoading}
            isError={isError}
            errorStateEntity={t('pieces')}
            onRetry={refetchPieces}
            pageInBrowser
          />
        )}
      </div>
    </AdminPage>
  );
};

function AvailableToCell({
  sets,
  pieceName,
}: {
  sets: PieceSet[] | undefined;
  pieceName: string;
}) {
  if (sets === undefined) {
    return null;
  }
  const included = piecesV5Utils.setsIncludingPiece({ sets, pieceName });
  if (included.length === 0) {
    return <span className="text-gray-11">{t('Not in any set')}</span>;
  }
  if (included.length === sets.length) {
    return <span>{t('All sets')}</span>;
  }
  const { shared, projectSpecific } = piecesV5Utils.splitSets(included);
  if (shared.length === 0) {
    return (
      <span className="block truncate">
        {t(
          '{count, plural, one {# project-specific set} other {# project-specific sets}}',
          { count: projectSpecific.length },
        )}
      </span>
    );
  }
  const shown = shared.slice(0, 3).map((set) => set.name);
  const rest = included.length - shown.length;
  return (
    <span className="block truncate">
      {rest > 0
        ? t('{names} +{count}', { names: shown.join(', '), count: rest })
        : shown.join(', ')}
    </span>
  );
}

const SEARCH_PARAM = 'name';
const SEARCH_DEBOUNCE_MS = 300;

type PieceColumn = ColumnDef<RowDataWithActions<PieceMetadataModelSummary>>;
