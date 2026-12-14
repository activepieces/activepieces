import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  ProjectType,
  ProjectWithLimits,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { CheckIcon, Package, Trash } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Trans } from 'react-i18next';
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  adminPageResources,
} from '@/app/components/admin';
import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
  BulkAction,
} from '@/components/custom/data-table';
import { dataTableFilterUtils } from '@/components/custom/data-table/data-table-filter-utils';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { LockedFeatureUsage } from '@/features/billing';
import { pieceSetQueries } from '@/features/piece-sets';
import { workerGroupsLock } from '@/features/platform-admin';
import {
  CreateProjectButton,
  projectCollectionUtils,
} from '@/features/projects';
import { PlatformAdminProjectAlertSubscriptionBulkActions } from '@/features/projects/components/platform-admin-project-alert-subscription-bulk-actions';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';

import { workerGroupsQueries } from '../infra/workers/worker-groups/hooks';

import { projectsTableColumns } from './columns';
import {
  PIECE_SETS_LIMIT,
  platformProjectQueries,
  projectsListSearch,
} from './project/platform-project-queries';
import { projectDeleteUtils } from './project-delete-utils';

export default function ProjectsPage() {
  const { platform } = platformHooks.useCurrentPlatform();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const currentProjectId = authenticationSession.getProjectId();
  const defaultProjectIds = useMemo(
    () =>
      new Set(
        platform.plan.projectRolesEnabled ? platform.defaultProjectIds : [],
      ),
    [platform.plan.projectRolesEnabled, platform.defaultProjectIds],
  );

  const typeFilter = dataTableFilterUtils.getSelectedValues({
    searchParams,
    key: 'type',
    allowedValues: PROJECT_TYPES,
    defaultValues: DEFAULT_TYPES,
  }) as ProjectType[];
  const {
    data: projectsPage,
    isLoading,
    isError,
    refetch,
  } = platformProjectQueries.usePage({
    cursor: searchParams.get(CURSOR_QUERY_PARAM) ?? undefined,
    limit: Number(searchParams.get(LIMIT_QUERY_PARAM)) || 10,
    displayName: searchParams.get('displayName') || undefined,
    types: typeFilter.length > 0 ? typeFilter : undefined,
  });
  const { data: pieceSetsPage } = pieceSetQueries.usePieceSets({
    limit: PIECE_SETS_LIMIT,
  });
  const { data: workerGroupsOverview } = workerGroupsQueries.useOverview({
    poll: false,
  });
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const showWorkerGroups =
    workerGroupsLock.reason({ edition, plan: platform.plan }) === null;

  const { data: allProjects } = projectCollectionUtils.useAllPlatformProjects();
  const [selectedRows, setSelectedRows] = useState<ProjectWithLimits[]>([]);
  const teamProjectsCount = allProjects.filter(
    (project) => project.type === ProjectType.TEAM,
  ).length;

  const columns = useMemo(
    () =>
      projectsTableColumns({
        platform,
        pieceSets: pieceSetsPage?.data,
        workerGroupsOverview,
        showWorkerGroups,
      }),
    [platform, pieceSetsPage?.data, workerGroupsOverview, showWorkerGroups],
  );

  const columnsWithCheckbox: ColumnDef<
    RowDataWithActions<ProjectWithLimits>
  >[] = [
    {
      id: 'select',
      accessorKey: 'select',
      size: 40,
      minSize: 40,
      maxSize: 40,
      header: ({ table }) => {
        const selectableRows = table
          .getRowModel()
          .rows.filter((row) => row.original.id !== currentProjectId);
        const allSelectableSelected =
          selectableRows.length > 0 &&
          selectableRows.every((row) => row.getIsSelected());
        const someSelectableSelected = selectableRows.some((row) =>
          row.getIsSelected(),
        );

        return (
          <Checkbox
            checked={
              allSelectableSelected ||
              (someSelectableSelected && 'indeterminate')
            }
            onCheckedChange={(value) => {
              const isChecked = !!value;
              selectableRows.forEach((row) => row.toggleSelected(isChecked));

              if (isChecked) {
                const selectableProjects = selectableRows.map(
                  (row) => row.original,
                );
                const newSelectedRows = [
                  ...selectableProjects,
                  ...selectedRows,
                ];
                const uniqueRows = Array.from(
                  new Map(
                    newSelectedRows.map((item) => [item.id, item]),
                  ).values(),
                );
                setSelectedRows(uniqueRows);
              } else {
                const filteredRows = selectedRows.filter(
                  (row) =>
                    !selectableRows.some((r) => r.original.id === row.id),
                );
                setSelectedRows(filteredRows);
              }
            }}
          />
        );
      },
      cell: ({ row }) => {
        const isDisabled = row.original.id === currentProjectId;
        const isChecked = selectedRows.some(
          (selectedRow) => selectedRow.id === row.original.id,
        );

        return (
          <Tooltip>
            <TooltipTrigger>
              <div
                className={isDisabled ? 'cursor-not-allowed' : ''}
                onClick={(e) => e.stopPropagation()}
              >
                <Checkbox
                  checked={isChecked}
                  disabled={isDisabled}
                  onCheckedChange={(value) => {
                    if (isDisabled) return;

                    const isChecked = !!value;
                    let newSelectedRows = [...selectedRows];
                    if (isChecked) {
                      const exists = newSelectedRows.some(
                        (selectedRow) => selectedRow.id === row.original.id,
                      );
                      if (!exists) {
                        newSelectedRows.push(row.original);
                      }
                    } else {
                      newSelectedRows = newSelectedRows.filter(
                        (selectedRow) => selectedRow.id !== row.original.id,
                      );
                    }
                    setSelectedRows(newSelectedRows);
                    row.toggleSelected(!!value);
                  }}
                />
              </div>
            </TooltipTrigger>
            {isDisabled && (
              <TooltipContent side="right">
                {t(
                  'Cannot delete active project, switch to another project first',
                )}
              </TooltipContent>
            )}
          </Tooltip>
        );
      },
    },
    ...columns,
  ];

  const bulkActions: BulkAction<ProjectWithLimits>[] = useMemo(
    () => [
      {
        render: (
          _: RowDataWithActions<ProjectWithLimits>[],
          resetSelection: () => void,
        ) => (
          <PlatformAdminProjectAlertSubscriptionBulkActions
            selectedProjects={selectedRows}
            resetSelection={() => {
              resetSelection();
              setSelectedRows([]);
            }}
          />
        ),
      },
      {
        render: (
          tableSelection: RowDataWithActions<ProjectWithLimits>[],
          resetSelection: () => void,
        ) => {
          const deletableProjects = tableSelection.filter(
            (row) =>
              row.id !== currentProjectId && !defaultProjectIds.has(row.id),
          );
          const selectedDefaultProjects = tableSelection.filter((row) =>
            defaultProjectIds.has(row.id),
          );
          const onlyDefaultProjectsBlockDelete =
            deletableProjects.length === 0 &&
            selectedDefaultProjects.length > 0;
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    tabIndex={onlyDefaultProjectsBlockDelete ? 0 : undefined}
                    aria-label={
                      onlyDefaultProjectsBlockDelete
                        ? t(
                            "Default projects can't be deleted. Remove them from default projects first.",
                          )
                        : undefined
                    }
                  >
                    <ConfirmationDeleteDialog
                      title={t('Delete Projects')}
                      message={
                        <>
                          {t(
                            'The selected projects and all their data will be permanently deleted.',
                          )}
                          {selectedDefaultProjects.length > 0 && (
                            <span className="block pt-2">
                              {t('skippedDefaultProjects', {
                                count: selectedDefaultProjects.length,
                                names: selectedDefaultProjects
                                  .map((row) => row.displayName)
                                  .join(', '),
                              })}{' '}
                              <Link
                                to="/platform/users/roles"
                                className="whitespace-nowrap font-medium text-accent-11 hover:underline"
                              >
                                {t('Go to Roles & Access')}
                              </Link>
                            </span>
                          )}
                        </>
                      }
                      entityName={t('Projects')}
                      buttonText={t('deleteProjectsCount', {
                        count: deletableProjects.length,
                      })}
                      pendingText={t('deletingProjectsCount', {
                        count: deletableProjects.length,
                      })}
                      controlId={AdminControl.PROJECTS_DELETE_CONFIRM}
                      mutationFn={async () => {
                        const failures = await projectCollectionUtils.delete(
                          deletableProjects,
                        );
                        await queryClient.invalidateQueries({
                          queryKey: platformProjectQueries.keys.all,
                        });
                        if (failures.length === 0) {
                          resetSelection();
                          setSelectedRows([]);
                          return;
                        }
                        const failedIds = new Set(
                          failures.map(({ project }) => project.id),
                        );
                        const deletedIds = new Set(
                          deletableProjects
                            .filter((project) => !failedIds.has(project.id))
                            .map((project) => project.id),
                        );
                        setSelectedRows(
                          tableSelection.filter(
                            (row) => !deletedIds.has(row.id),
                          ),
                        );
                        toast.error(
                          deletableProjects.length === 1 ? (
                            t("Couldn't delete the project")
                          ) : (
                            <Trans
                              i18nKey="<b>{failed} of {total} projects</b> couldn't be deleted"
                              values={{
                                failed: failures.length,
                                total: deletableProjects.length,
                              }}
                              components={{
                                b: <span className="font-semibold" />,
                              }}
                            />
                          ),
                          {
                            description:
                              projectDeleteUtils.describeFailures(failures),
                            duration: 5000,
                          },
                        );
                      }}
                      onError={() => {
                        toast.error(t("Couldn't delete projects"));
                      }}
                    >
                      {tableSelection.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger-11 hover:text-danger-11"
                          disabled={deletableProjects.length === 0}
                          {...adminControl(AdminControl.PROJECTS_DELETE_OPEN)}
                        >
                          <Trash className="mr-1 w-4" />
                          {t('Delete')}
                        </Button>
                      )}
                    </ConfirmationDeleteDialog>
                  </span>
                </TooltipTrigger>
                {onlyDefaultProjectsBlockDelete && (
                  <TooltipContent>
                    {t(
                      "Default projects can't be deleted. Remove them from default projects first.",
                    )}
                  </TooltipContent>
                )}
              </Tooltip>
            </div>
          );
        },
      },
    ],
    [selectedRows, currentProjectId, defaultProjectIds, queryClient],
  );

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Projects')}
        description={t('Manage your automation projects')}
        resources={adminPageResources.projects}
      >
        <LockedFeatureUsage
          featureKey="PROJECTS"
          unlocked={
            isNil(platform.plan.billedTeamProjectsLimit) ||
            teamProjectsCount < platform.plan.billedTeamProjectsLimit
          }
          used={teamProjectsCount}
          limit={platform.plan.billedTeamProjectsLimit}
          label={t('team projects')}
        >
          <CreateProjectButton
            variant="full"
            projects={allProjects}
            onCreate={() =>
              queryClient.invalidateQueries({
                queryKey: platformProjectQueries.keys.pages,
              })
            }
          />
        </LockedFeatureUsage>
      </AdminPageHeader>
      <AdminDataTable
        getRowClassName={() => 'h-12 hover:bg-gray-3'}
        getRowId={(project) => project.id}
        emptyStateTextTitle={t('No projects found')}
        emptyStateTextDescription={t(
          'Start by creating projects to manage your automation teams',
        )}
        emptyStateIcon={<Package />}
        onRowClick={(project, newWindow) => {
          const path = `/platform/projects/${project.id}`;
          projectsListSearch.remember(location.search);
          if (newWindow) {
            window.open(path, '_blank', 'noopener');
            return;
          }
          navigate(path);
        }}
        filters={[
          {
            type: 'input',
            title: t('Name'),
            accessorKey: 'displayName',
            icon: CheckIcon,
          },
          {
            type: 'select',
            title: t('Type'),
            accessorKey: 'type',
            defaultValues: DEFAULT_TYPES,
            options: Object.values(ProjectType).map((type) => {
              return {
                label:
                  formatUtils.convertEnumToHumanReadable(type) + ' Project',
                value: type,
              };
            }),
            icon: CheckIcon,
          },
        ]}
        columns={columnsWithCheckbox}
        page={projectsPage}
        isLoading={isLoading}
        isError={isError}
        onRetry={refetch}
        errorStateEntity={t('projects')}
        bulkActions={bulkActions}
      />
    </AdminPage>
  );
}

const PROJECT_TYPES: string[] = Object.values(ProjectType);
const DEFAULT_TYPES = [ProjectType.TEAM];
