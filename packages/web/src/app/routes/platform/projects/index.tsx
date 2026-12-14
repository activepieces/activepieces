import { isNil } from '@activepieces/core-utils';
import { ProjectType, ProjectWithLimits } from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { CheckIcon, Package, Pencil, Trash } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import { RowDataWithActions, BulkAction } from '@/components/custom/data-table';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { LockedFeatureUsage } from '@/features/billing';
import { globalConnectionsQueries } from '@/features/connections';
import {
  CreateProjectButton,
  EditProjectDialog,
  projectCollectionUtils,
} from '@/features/projects';
import { PlatformAdminProjectAlertSubscriptionBulkActions } from '@/features/projects/components/platform-admin-project-alert-subscription-bulk-actions';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { formatUtils } from '@/lib/format-utils';

import { projectsTableColumns } from './columns';
import { projectsListSearch } from './project/platform-project-queries';
import { projectDeleteUtils } from './project-delete-utils';

export default function ProjectsPage() {
  const { platform } = platformHooks.useCurrentPlatform();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { project: currentProject } =
    projectCollectionUtils.useCurrentProject();
  const defaultProjectIds = useMemo(
    () =>
      new Set(
        platform.plan.projectRolesEnabled ? platform.defaultProjectIds : [],
      ),
    [platform.plan.projectRolesEnabled, platform.defaultProjectIds],
  );

  useEffect(() => {
    if (!searchParams.has('type')) {
      setSearchParams(
        (prev) => {
          const newParams = new URLSearchParams(prev);
          newParams.set('type', ProjectType.TEAM);
          return newParams;
        },
        { replace: true },
      );
    }
  }, []);

  const displayNameFilter = searchParams.get('displayName') || undefined;
  const typeFilter = searchParams.getAll('type');

  const filters = useMemo(
    () => ({
      displayName: displayNameFilter,
      type:
        typeFilter.length > 0
          ? typeFilter.map((t) => t as ProjectType)
          : undefined,
    }),
    [displayNameFilter, typeFilter.join(',')],
  );

  const { data: allProjects } =
    projectCollectionUtils.useAllPlatformProjects(filters);

  const [selectedRows, setSelectedRows] = useState<ProjectWithLimits[]>([]);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editDialogProjectId, setEditDialogProjectId] = useState<string>('');
  const editDialogProject = allProjects.find(
    (project) => project.id === editDialogProjectId,
  );
  const { data: allGlobalConnectionsPage } =
    globalConnectionsQueries.useGlobalConnections({
      request: { limit: 9999 },
      extraKeys: [],
    });
  const teamProjectsCount = allProjects.filter(
    (project) => project.type === ProjectType.TEAM,
  ).length;

  const allProjectsWithGlobalConnectionsCount = useMemo(() => {
    return allProjects.map((project) => ({
      ...project,
      globalConnectionsCount:
        allGlobalConnectionsPage?.data?.filter((connection) =>
          connection.projectIds.includes(project.id),
        ).length ?? 0,
    }));
  }, [allProjects, allGlobalConnectionsPage?.data]);
  const columns = useMemo(
    () =>
      projectsTableColumns({
        platform,
      }),
    [platform],
  );

  const columnsWithCheckbox: ColumnDef<
    RowDataWithActions<ProjectWithLimits & { globalConnectionsCount: number }>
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
          .rows.filter((row) => row.original.id !== currentProject?.id);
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
        const isCurrentProject = row.original.id === currentProject?.id;
        const isDisabled = isCurrentProject;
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
                {isCurrentProject
                  ? t(
                      'Cannot delete active project, switch to another project first',
                    )
                  : t(
                      "Personal projects cannot be deleted, and you can't subscribe to their alerts",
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
              row.id !== currentProject?.id && !defaultProjectIds.has(row.id),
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
                        if (failures.length === 0) {
                          resetSelection();
                          setSelectedRows([]);
                          return;
                        }
                        // Deleted rows leave the table; the table keeps the
                        // rest selected, so mirror that here.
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
    [selectedRows, currentProject, defaultProjectIds],
  );

  const actions = [
    (row: ProjectWithLimits) => {
      return (
        <div className="flex items-end justify-end">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                {...adminControl(AdminControl.PROJECTS_EDIT_OPEN)}
                onClick={async (e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setEditDialogProjectId(row.id);
                  setEditDialogOpen(true);
                }}
              >
                <Pencil className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('Edit project')}</TooltipContent>
          </Tooltip>
        </div>
      );
    },
  ];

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
          <CreateProjectButton variant="full" projects={allProjects} />
        </LockedFeatureUsage>
      </AdminPageHeader>
      <AdminDataTable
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
        page={{
          data: allProjectsWithGlobalConnectionsCount,
          next: null,
          previous: null,
        }}
        isLoading={false}
        isError={false}
        errorStateEntity={t('projects')}
        clientPagination={true}
        bulkActions={bulkActions}
        actions={actions}
      />
      <EditProjectDialog
        open={editDialogOpen}
        onClose={() => {
          setEditDialogOpen(false);
        }}
        initialValues={
          editDialogProject && {
            projectName: editDialogProject.displayName,
            externalId: editDialogProject.externalId ?? undefined,
            sensitive: editDialogProject.sensitive,
          }
        }
        projectId={editDialogProjectId}
      />
    </AdminPage>
  );
}
