import { Permission } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  AppConnectionStatus,
  MAX_PLATFORM_APP_CONNECTION_OWNERS,
  PlatformAppConnectionsListItem,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  AppWindow,
  CheckIcon,
  Globe,
  Link,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  User,
} from 'lucide-react';
import { ComponentType, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';

import {
  AdminDataTable,
  AdminEmpty,
  AdminPage,
  AdminPageHeader,
  StatusDot,
  adminPageResources,
} from '@/app/components/admin';
import { globalConnectionAccessUtils } from '@/app/connections/global-connection-access-fields';
import {
  CURSOR_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { DataTableFilter } from '@/components/custom/data-table/data-table-filter';
import { DataTableSelectPopover } from '@/components/custom/data-table/data-table-select-popover';
import { FormattedDate } from '@/components/custom/formatted-date';
import { SearchInput } from '@/components/custom/search-input';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { LockedFeatureRow } from '@/features/billing';
import { PieceIconWithPieceName } from '@/features/pieces';
import {
  PLATFORM_CONNECTIONS_WHERE_GLOBAL,
  PLATFORM_CONNECTIONS_WHERE_PARAM,
  platformAppConnectionsQueries,
} from '@/features/platform-admin/hooks/platform-app-connections-hooks';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { statusColors } from '@/lib/status-colors';
import { connectionHealthUtils } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { AddGlobalConnectionDialog } from './add-global-connection-dialog';
import {
  DeletePlatformConnectionDialog,
  ReconnectPlatformConnectionDialog,
  RenamePlatformConnectionDialog,
} from './connection-dialogs';
import { connectionLabels } from './connection-labels';
import { ConnectionSheet } from './connection-sheet';

const SEARCH_PARAM = 'displayName';
const CONNECTION_ID_PARAM = 'connectionId';
const FILTER_PARAMS = [
  SEARCH_PARAM,
  'status',
  PLATFORM_CONNECTIONS_WHERE_PARAM,
  'ownerIds',
  'pieceName',
  'projectIds',
];
const STATUS_FILTER_ORDER = [
  AppConnectionStatus.ACTIVE,
  AppConnectionStatus.ERROR,
  AppConnectionStatus.MISSING,
];

export default function PlatformConnectionsPage() {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCommunity = edition === ApEdition.COMMUNITY;
  const globalEnabled = platform.plan.globalConnectionsEnabled && !isCommunity;
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_APP_CONNECTION);
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedConnectionId = searchParams.get(CONNECTION_ID_PARAM);

  const {
    data: connections,
    isLoading,
    isLoadingError: isError,
    refetch,
  } = platformAppConnectionsQueries.useList();
  const { data: owners } = platformAppConnectionsQueries.useOwners();

  const [activeId, setActiveId] = useState<string | null>(linkedConnectionId);
  const [dialog, setDialog] = useState<RowDialog | null>(null);
  const [sheetOpen, setSheetOpen] = useState(linkedConnectionId !== null);
  const setSheetOpenAndClearLink = (open: boolean) => {
    setSheetOpen(open);
    if (!open && searchParams.has(CONNECTION_ID_PARAM)) {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.delete(CONNECTION_ID_PARAM);
          return params;
        },
        { replace: true },
      );
    }
  };

  const active =
    connections?.data.find((connection) => connection.id === activeId) ?? null;
  const canManage = (connection: PlatformAppConnectionsListItem) =>
    canWrite && (!connectionLabels.isGlobal(connection) || globalEnabled);

  const openDialog = ({
    connection,
    kind,
  }: {
    connection: PlatformAppConnectionsListItem;
    kind: RowDialog;
  }) => {
    setActiveId(connection.id);
    setDialog(kind);
  };

  const hasFilters = FILTER_PARAMS.some((key) => searchParams.has(key));
  const isFirstPage = !searchParams.has(CURSOR_QUERY_PARAM);
  const hasNoConnections =
    !isLoading &&
    !isError &&
    !hasFilters &&
    isFirstPage &&
    connections?.data.length === 0;

  const columns: (ColumnDef<
    RowDataWithActions<PlatformAppConnectionsListItem>
  > & { notClickable?: boolean })[] = [
    {
      id: 'connection',
      size: 200,
      header: () => t('Connection'),
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-2">
          <PieceIconWithPieceName
            pieceName={row.original.pieceName}
            showTooltip={false}
            size="sm"
          />
          <TextWithTooltip tooltipMessage={row.original.displayName}>
            <span className="truncate text-gray-12">
              {row.original.displayName}
            </span>
          </TextWithTooltip>
        </div>
      ),
    },
    {
      id: 'where',
      size: 175,
      header: () => t('Where'),
      cell: ({ row }) => <WhereCell connection={row.original} />,
    },
    {
      id: 'owner',
      size: 140,
      header: () => t('Owner'),
      cell: ({ row }) => {
        const name = connectionLabels.ownerName(row.original);
        return (
          <TextWithTooltip tooltipMessage={row.original.owner?.email ?? ''}>
            <span className="truncate text-gray-11">{name ?? t('N/A')}</span>
          </TextWithTooltip>
        );
      },
    },
    {
      id: 'connectionStatus',
      size: 165,
      header: () => t('Status'),
      cell: ({ row }) => (
        <StatusDot
          status={connectionHealthUtils.ofConnection(row.original.status)}
        >
          {connectionLabels.status(row.original.status)}
        </StatusDot>
      ),
    },
    {
      id: 'updated',
      size: 100,
      header: () => t('Updated'),
      cell: ({ row }) => (
        <FormattedDate
          date={new Date(row.original.updated)}
          className="text-gray-11"
        />
      ),
    },
    {
      id: 'actions',
      size: 144,
      header: () => null,
      notClickable: true,
      cell: ({ row }) => {
        const connection = row.original;
        if (!canManage(connection)) {
          return null;
        }
        return (
          <div
            className="flex items-center justify-end gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {connection.status === AppConnectionStatus.ERROR && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={() => openDialog({ connection, kind: 'reconnect' })}
                {...adminControl(
                  AdminControl.CONNECTIONS_CONNECTION_RECONNECT_OPEN,
                )}
              >
                {t('Reconnect')}
              </Button>
            )}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={t('More actions')}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => openDialog({ connection, kind: 'reconnect' })}
                >
                  <RotateCw />
                  {t('Reconnect')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => openDialog({ connection, kind: 'rename' })}
                >
                  <Pencil />
                  {t('Rename')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => openDialog({ connection, kind: 'delete' })}
                >
                  <Trash2 />
                  {t('Delete connection')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const refresh = () => {
    refetch().catch(() => undefined);
  };

  return (
    <AdminPage width="wide">
      <AdminPageHeader
        title={t('Connections')}
        description={
          globalEnabled
            ? t(
                'Every connection in your projects, plus global connections shared with projects.',
              )
            : t('Every connection builders made in your projects.')
        }
        resources={adminPageResources.connections}
      >
        {globalEnabled && canWrite && (
          <AddGlobalConnectionDialog onConnectionCreated={refresh}>
            <Button {...adminControl(AdminControl.CONNECTIONS_CONNECTION_OPEN)}>
              <Plus className="size-4" />
              {t('Add global connection')}
            </Button>
          </AddGlobalConnectionDialog>
        )}
      </AdminPageHeader>
      {!isCommunity && (
        <LockedFeatureRow
          unlocked={platform.plan.globalConnectionsEnabled}
          featureKey="GLOBAL_CONNECTIONS"
          line={t('Global connections are locked.')}
        />
      )}
      {hasNoConnections ? (
        <AdminEmpty
          icon={<Link />}
          title={t('No connections yet')}
          description={
            globalEnabled && canWrite
              ? t(
                  'Connections show up here when builders sign in to an app. Add a global connection to give many projects the same account.',
                )
              : t('Connections show up here when builders sign in to an app.')
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {owners?.truncated && (
            <p className="text-xs text-gray-11">
              {t('Owner filter is limited to the first {count} owners', {
                count: MAX_PLATFORM_APP_CONNECTION_OWNERS,
              })}
            </p>
          )}
          <AdminDataTable
            emptyStateTextTitle={t('No matching connections')}
            emptyStateTextDescription={t('Try a different search or filter.')}
            emptyStateIcon={<Link />}
            columns={columns}
            page={connections}
            isLoading={isLoading}
            isError={isError}
            errorStateEntity={t('connections')}
            onRetry={refresh}
            customFilters={[
              <ConnectionsSearch key="search" />,
              <DataTableFilter
                key="status"
                type="select"
                title={t('Status')}
                accessorKey="status"
                icon={CheckIcon}
                iconInBadge
                options={STATUS_FILTER_ORDER.map((status) => ({
                  label: connectionLabels.status(status),
                  value: status,
                  icon: STATUS_DOT_ICONS[status],
                }))}
              />,
              <WhereFilter key="where" includeGlobal={!isCommunity} />,
              <DataTableFilter
                key="owner"
                type="select"
                title={t('Owner')}
                accessorKey="ownerIds"
                icon={User}
                options={(owners?.data ?? []).map((owner) => ({
                  label: owner.email,
                  value: owner.id,
                }))}
              />,
              ...(hasFilters ? [<ClearFiltersLink key="clear" />] : []),
            ]}
            onRowClick={(row) => {
              setActiveId(row.id);
              setSheetOpen(true);
            }}
          />
        </div>
      )}

      <ConnectionSheet
        connection={active}
        open={sheetOpen && active !== null}
        onOpenChange={setSheetOpenAndClearLink}
        canManage={active ? canManage(active) : false}
        onReconnect={() => setDialog('reconnect')}
        onDelete={() => setDialog('delete')}
        onSaved={refresh}
      />
      {active && (
        <>
          <ReconnectPlatformConnectionDialog
            connection={active}
            open={dialog === 'reconnect'}
            onOpenChange={(open) => setDialog(open ? 'reconnect' : null)}
            onReconnected={refresh}
          />
          <RenamePlatformConnectionDialog
            connection={active}
            open={dialog === 'rename'}
            onOpenChange={(open) => setDialog(open ? 'rename' : null)}
            onRenamed={refresh}
          />
          <DeletePlatformConnectionDialog
            connection={active}
            open={dialog === 'delete'}
            onOpenChange={(open) => setDialog(open ? 'delete' : null)}
            onDeleted={() => {
              setSheetOpenAndClearLink(false);
              refresh();
            }}
          />
        </>
      )}
    </AdminPage>
  );
}

function ClearFiltersLink() {
  const [, setSearchParams] = useSearchParams();
  return (
    <Button
      variant="link"
      size="sm"
      className="h-9 px-2"
      onClick={() =>
        setSearchParams(
          (prev) => {
            const params = new URLSearchParams(prev);
            [...FILTER_PARAMS, CURSOR_QUERY_PARAM].forEach((key) =>
              params.delete(key),
            );
            return params;
          },
          { replace: true },
        )
      }
    >
      {t('Clear')}
    </Button>
  );
}

function ConnectionsSearch() {
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = searchParams.get(SEARCH_PARAM);
  const [value, setValue] = useState(applied ?? '');
  useEffect(() => {
    if (applied === null) {
      setValue('');
    }
  }, [applied]);
  const apply = useDebouncedCallback((next: string) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete(SEARCH_PARAM);
        params.delete(CURSOR_QUERY_PARAM);
        if (next.trim().length > 0) {
          params.set(SEARCH_PARAM, next.trim());
        }
        return params;
      },
      { replace: true },
    );
  }, 300);
  return (
    <div className="w-64">
      <SearchInput
        value={value}
        placeholder={t('Search by name or piece')}
        onChange={(next) => {
          setValue(next);
          apply(next);
        }}
      />
    </div>
  );
}

function WhereFilter({ includeGlobal }: { includeGlobal: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: projects } = projectCollectionUtils.useAllPlatformProjects();
  const current = searchParams.get(PLATFORM_CONNECTIONS_WHERE_PARAM);
  const options = [
    ...(includeGlobal
      ? [
          {
            label: t('Global'),
            value: PLATFORM_CONNECTIONS_WHERE_GLOBAL,
            icon: Globe,
          },
        ]
      : []),
    ...(projects ?? []).map((project) => ({
      label: getProjectName(project),
      value: project.id,
      icon: AppWindow,
    })),
  ];
  return (
    <DataTableSelectPopover
      title={t('Where')}
      selectedValues={new Set(current ? [current] : [])}
      options={options}
      handleFilterChange={(values) => {
        const next = values.find((value) => value !== current) ?? null;
        setSearchParams(
          (prev) => {
            const params = new URLSearchParams(prev);
            params.delete(PLATFORM_CONNECTIONS_WHERE_PARAM);
            params.delete(CURSOR_QUERY_PARAM);
            if (next) {
              params.set(PLATFORM_CONNECTIONS_WHERE_PARAM, next);
            }
            return params;
          },
          { replace: true },
        );
      }}
    />
  );
}

function statusDotIcon(status: AppConnectionStatus) {
  function StatusOptionDot({ className }: { className?: string }) {
    return (
      <span
        aria-hidden
        className={cn('flex shrink-0 items-center justify-center', className)}
      >
        <span
          className={cn(
            'size-2 rounded-full',
            statusColors.of(connectionHealthUtils.ofConnection(status)).dot,
          )}
        />
      </span>
    );
  }
  return StatusOptionDot;
}

const STATUS_DOT_ICONS: Record<
  AppConnectionStatus,
  ComponentType<{ className?: string }>
> = {
  [AppConnectionStatus.ACTIVE]: statusDotIcon(AppConnectionStatus.ACTIVE),
  [AppConnectionStatus.ERROR]: statusDotIcon(AppConnectionStatus.ERROR),
  [AppConnectionStatus.MISSING]: statusDotIcon(AppConnectionStatus.MISSING),
};

function WhereCell({
  connection,
}: {
  connection: PlatformAppConnectionsListItem;
}) {
  const { data: projects } = projectCollectionUtils.useAll();
  if (connectionLabels.isGlobal(connection)) {
    const count = connection.projects.length;
    const sharedWithAll = globalConnectionAccessUtils.isSharedWithAllProjects({
      projectIds: connection.projectIds,
      preSelectForNewProjects: connection.preSelectForNewProjects ?? false,
      allProjectIds: globalConnectionAccessUtils.teamProjectIds(projects ?? []),
    });
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-gray-12">
        <Globe className="size-4 shrink-0 text-gray-11" />
        <span className="shrink-0">{t('Global')}</span>
        <span className="text-gray-11">·</span>
        {count === 0 ? (
          <span>{t('No projects')}</span>
        ) : sharedWithAll ? (
          <span className="truncate">{t('All projects')}</span>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-default truncate underline decoration-dashed underline-offset-2">
                {t('{count, plural, =1 {1 project} other {# projects}}', {
                  count,
                })}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <ul className="flex max-w-64 flex-col gap-1">
                {connection.projects.map((project) => (
                  <li key={project.id} className="truncate">
                    {getProjectName(project)}
                  </li>
                ))}
              </ul>
            </TooltipContent>
          </Tooltip>
        )}
      </span>
    );
  }
  const project = connection.projects[0];
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-gray-12">
      <AppWindow className="size-4 shrink-0 text-gray-11" />
      <TextWithTooltip tooltipMessage={project ? getProjectName(project) : ''}>
        <span className="truncate">
          {project ? getProjectName(project) : t('N/A')}
        </span>
      </TextWithTooltip>
    </span>
  );
}

type RowDialog = 'reconnect' | 'rename' | 'delete';
