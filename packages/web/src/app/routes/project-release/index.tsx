import { Permission } from '@activepieces/core-utils';
import { ProjectRelease } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  ChevronDown,
  Eye,
  FolderOpenDot,
  GitBranch,
  MoreHorizontal,
  Package,
  RotateCcw,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import {
  CURSOR_QUERY_PARAM,
  DataTable,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { FormattedDate } from '@/components/custom/formatted-date';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  projectReleaseKeys,
  projectReleaseQueries,
} from '@/features/project-releases';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { PushEverythingDialog } from './push-everything-dialog';
import { ReleaseSource, releaseUtils } from './release-source';
import { useReleaseActions } from './use-release-actions';

const ProjectReleasesPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { checkAccess, isFetchingProjectRole } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_PROJECT_RELEASE);
  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limit = searchParams.get(LIMIT_QUERY_PARAM)
    ? parseInt(searchParams.get(LIMIT_QUERY_PARAM)!)
    : 10;
  const { data, isLoading, isError, refetch } =
    projectReleaseQueries.useProjectReleases({ cursor, limit });
  const { startFromGit, startFromProject, startRollback, dialogs } =
    useReleaseActions({
      onApplied: () =>
        queryClient.invalidateQueries({ queryKey: projectReleaseKeys.all }),
    });

  const detailColumns: ColumnDef<
    RowDataWithActions<ProjectRelease>,
    unknown
  >[] = [
    {
      accessorKey: 'type',
      size: 180,
      header: () => <span>{t('Source')}</span>,
      cell: ({ row }) => <ReleaseSource type={row.original.type} />,
    },
    {
      accessorKey: 'importedBy',
      size: 200,
      header: () => <span>{t('Created by')}</span>,
      cell: ({ row }) => {
        const by = releaseUtils.authorName(row.original);
        return (
          <TextWithTooltip tooltipMessage={by}>
            <span className="block truncate text-gray-12">{by}</span>
          </TextWithTooltip>
        );
      },
    },
    {
      accessorKey: 'created',
      size: 140,
      header: () => <span className="block text-right">{t('Created')}</span>,
      cell: ({ row }) => (
        <div className="text-right text-gray-11 tabular-nums">
          <FormattedDate date={new Date(row.original.created)} />
        </div>
      ),
    },
  ];

  const columns: ColumnDef<RowDataWithActions<ProjectRelease>, unknown>[] = [
    {
      accessorKey: 'name',
      size: 420,
      header: () => <span>{t('Release')}</span>,
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <TextWithTooltip tooltipMessage={row.original.name}>
            <span className="font-medium text-gray-12 break-words line-clamp-2 md:line-clamp-1">
              {row.original.name || t('Untitled')}
            </span>
          </TextWithTooltip>
          {row.original.description && (
            <TextWithTooltip tooltipMessage={row.original.description}>
              <span className="block truncate text-xs text-gray-11 max-md:hidden">
                {row.original.description}
              </span>
            </TextWithTooltip>
          )}
          <span className="truncate text-xs text-gray-11 md:hidden">
            {releaseUtils.sourceLabel(row.original.type)}
            {' · '}
            {releaseUtils.authorName(row.original)}
            {' · '}
            <FormattedDate date={new Date(row.original.created)} />
          </span>
        </div>
      ),
    },
    ...detailColumns,
    {
      accessorKey: 'actions',
      size: 64,
      header: () => <span className="sr-only">{t('Actions')}</span>,
      cell: ({ row }) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('More actions for {name}', {
                  name: row.original.name,
                })}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onSelect={() => navigate(`/releases/${row.original.id}`)}
              >
                <Eye className="size-4" />
                {t('View release')}
              </DropdownMenuItem>
              <PermissionNeededTooltip hasPermission={canWrite}>
                <DropdownMenuItem
                  disabled={!canWrite}
                  onSelect={() => startRollback(row.original)}
                >
                  <RotateCcw className="size-4" />
                  {t('Roll back to this release')}
                </DropdownMenuItem>
              </PermissionNeededTooltip>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col w-full">
      <ProjectPageHeader
        title={t('Releases')}
        actions={
          <>
            <PermissionNeededTooltip hasPermission={canWrite}>
              <PushEverythingDialog>
                <Button variant="outline" disabled={!canWrite}>
                  {t('Push to Git')}
                </Button>
              </PushEverythingDialog>
            </PermissionNeededTooltip>
            <PermissionNeededTooltip hasPermission={canWrite}>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button disabled={!canWrite}>
                    {t('Create release')}
                    <ChevronDown className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuItem onSelect={startFromGit}>
                    <GitBranch className="size-4" />
                    {t('From Git')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={startFromProject}>
                    <FolderOpenDot className="size-4" />
                    {t('From another project')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </PermissionNeededTooltip>
          </>
        }
      />
      {!isFetchingProjectRole && (
        <>
          {!canWrite && <ViewOnlyNote className="px-4 pb-2" />}
          <div className="max-md:[&_tr>*:first-child]:w-auto! max-md:[&_tr>*:first-child]:min-w-0! max-md:[&_tr>*:first-child]:max-w-none! max-md:[&_tr>*:nth-child(2)]:hidden max-md:[&_tr>*:nth-child(3)]:hidden max-md:[&_tr>*:nth-child(4)]:hidden">
            <DataTable
              emptyStateTextTitle={t('No releases yet')}
              emptyStateTextDescription={t(
                'A release brings flows, tables and connections into this project from Git or another project. You can roll back to any release.',
              )}
              emptyStateIcon={<Package className="size-5 text-gray-11" />}
              columns={columns}
              page={data}
              isLoading={isLoading}
              isError={isError}
              errorStateEntity={t('releases')}
              onRetry={refetch}
              onRowClick={(row) => navigate(`/releases/${row.id}`)}
            />
          </div>
        </>
      )}
      {dialogs}
    </div>
  );
};

ProjectReleasesPage.displayName = 'ProjectReleasesPage';
export { ProjectReleasesPage };
