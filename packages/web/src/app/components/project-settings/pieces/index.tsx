import { isNil } from '@activepieces/core-utils';
import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Info, Package } from 'lucide-react';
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
      <DataTableColumnHeader column={column} title={t('App')} />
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
      <DataTableColumnHeader column={column} title={t('Name')} />
    ),
    cell: ({ row }) => {
      return <div className="text-left">{row.original.displayName}</div>;
    },
  },
  {
    accessorKey: 'packageName',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('Package')} />
    ),
    cell: ({ row }) => {
      return <div className="text-left">{row.original.name}</div>;
    },
  },
  {
    accessorKey: 'version',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('Version')} />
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
        <Alert variant="default" className="border-0 bg-gray-2">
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
      <div className="max-md:[&_tr>*:nth-child(3)]:hidden max-md:[&_tr>*:nth-child(4)]:hidden">
        <DataTable
          emptyStateTextTitle={t('No apps found')}
          emptyStateTextDescription={t(
            'Ask an admin to add apps to this project.',
          )}
          emptyStateIcon={<Package />}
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
          toolbarClassName="px-0"
        />
      </div>
    </div>
  );
};

PiecesSettings.displayName = 'PiecesSettings';
export { PiecesSettings };
