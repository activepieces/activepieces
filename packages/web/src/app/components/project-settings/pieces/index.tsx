import { isNil } from '@activepieces/core-utils';
import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Info, Package, Puzzle, Tag, Hash, GitBranch } from 'lucide-react';
import { useMemo, useState } from 'react';

import { DataTable, RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { DataTableInputPopover } from '@/components/custom/data-table/data-table-input-popover';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { LockedFeatureRow } from '@/features/billing';
import { pieceSetQueries } from '@/features/piece-sets';
import { PieceIcon, piecesHooks } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';

const columns: ColumnDef<RowDataWithActions<PieceMetadataModelSummary>>[] = [
  {
    accessorKey: 'name',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('App')} icon={Puzzle} />
    ),
    cell: ({ row }) => {
      return (
        <div className="text-left">
          <PieceIcon
            size={'sm'}
            border={true}
            displayName={row.original.displayName}
            logoUrl={row.original.logoUrl}
            showTooltip={false}
          />
        </div>
      );
    },
  },
  {
    accessorKey: 'displayName',
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Name')}
        icon={Tag}
      />
    ),
    cell: ({ row }) => {
      return <div className="text-left">{row.original.displayName}</div>;
    },
  },
  {
    accessorKey: 'packageName',
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Package')}
        icon={Hash}
      />
    ),
    cell: ({ row }) => {
      return <div className="text-left">{row.original.name}</div>;
    },
  },
  {
    accessorKey: 'version',
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Version')}
        icon={GitBranch}
      />
    ),
    cell: ({ row }) => {
      return <div className="text-left">{row.original.version}</div>;
    },
  },
];

const PiecesSettings = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const [searchQuery, setSearchQuery] = useState('');
  const { pieces, isLoading, isError, refetch } = piecesHooks.usePieces({
    searchQuery,
    isTableQuery: true,
  });

  const { data: pieceSet } = pieceSetQueries.useProjectPieceSet(project.id);

  const customFilters = useMemo(
    () => [
      <DataTableInputPopover
        key="search"
        title={t('App name')}
        filterValue={searchQuery}
        handleFilterChange={setSearchQuery}
      />,
    ],
    [searchQuery],
  );

  return (
    <div className="space-y-6">
      <LockedFeatureRow
        unlocked={platform.plan.managePiecesEnabled}
        featureKey="PIECES"
        line={t('Choosing which apps this project can use is locked.')}
      />
      {platform.plan.managePiecesEnabled && (
        <Alert variant="primary">
          <Info className="size-4" />
          <AlertDescription className="flex items-center gap-2">
            {t(
              "This project's apps come from an app set. Ask an admin to change it.",
            )}
            {!isNil(pieceSet) && (
              <Badge
                variant="outline"
                className="ml-1 font-medium"
                data-testid="project-settings-piece-set"
              >
                {pieceSet.name}
              </Badge>
            )}
          </AlertDescription>
        </Alert>
      )}
      <DataTable
        emptyStateTextTitle={t('No apps found')}
        emptyStateTextDescription={t(
          'Ask an admin to add apps to this project.',
        )}
        emptyStateIcon={<Package className="size-14" />}
        columns={columns}
        customFilters={customFilters}
        page={{
          data: pieces ?? [],
          next: null,
          previous: null,
        }}
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('apps')}
        onRetry={refetch}
        hidePagination={true}
      />
    </div>
  );
};

PiecesSettings.displayName = 'PiecesSettings';
export { PiecesSettings };
