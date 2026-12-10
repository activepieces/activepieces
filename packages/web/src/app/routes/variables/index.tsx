import { Permission } from '@activepieces/core-utils';
import { VariableWithoutSensitiveData } from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Link2, RotateCw, Search, Trash2, Variable } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { VariableDialog } from '@/app/variables/variable-dialog';
import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import {
  BulkAction,
  DataTable,
  DataTableFilters,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { FormattedDate } from '@/components/custom/formatted-date';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { PlusIcon } from '@/components/icons/plus';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  variablesMutations,
  variablesQueries,
} from '@/features/variables/hooks/variables-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { ownerColumnHooks } from '@/hooks/owner-column-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { OwnerCell, ownerFilterLast } from '../connections/connection-cells';
import { ConnectionsPageTop } from '../connections/connections-view';
import {
  RowMenuItem,
  RowMenuTrigger,
  ViewOnlyNote,
} from '../connections/row-menu';

const copyReferenceToClipboard = (name: string) =>
  clipboardUtils.copy({
    value: `{{variables['${name}']}}`,
  });

function VariablesPage() {
  const projectId = authenticationSession.getProjectId()!;
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(Permission.WRITE_VARIABLE);
  const navigate = useNavigate();
  const location = useLocation();
  const { isEmbedded } = useEmbedding().embedState;

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<
    VariableWithoutSensitiveData | undefined
  >(undefined);
  const [deleting, setDeleting] = useState<
    VariableWithoutSensitiveData | undefined
  >(undefined);
  const [selectedRows, setSelectedRows] = useState<
    VariableWithoutSensitiveData[]
  >([]);
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false);

  const { cursor, limit, name, ownerEmails } =
    variablesQueries.useListSearchParams();

  const {
    data: variables,
    isLoading,
    isError,
    refetch,
  } = variablesQueries.useVariables({
    request: {
      projectId,
      cursor,
      limit,
      name,
    },
    extraKeys: [
      'variables',
      cursor ?? '',
      String(limit),
      name ?? '',
      projectId,
    ],
  });

  const { mutateAsync: deleteVariable } =
    variablesMutations.useBulkDeleteVariables(refetch);

  const { data: owners } = variablesQueries.useVariableOwners(projectId);

  const filteredData = useMemo(() => {
    if (!variables?.data) return undefined;
    if (ownerEmails.length === 0) return variables;
    return {
      data: variables.data.filter(
        (v) => v.owner && ownerEmails.includes(v.owner.email),
      ),
      next: variables.next,
      previous: variables.previous,
    };
  }, [variables, ownerEmails]);

  const filters: DataTableFilters<keyof VariableWithoutSensitiveData>[] =
    ownerColumnHooks
      .useOwnerColumnFilter<VariableWithoutSensitiveData>(
        [
          {
            type: 'input',
            title: t('Name'),
            accessorKey: 'name',
            icon: Search,
          },
        ],
        1,
        owners,
      )
      .sort(ownerFilterLast);

  const columns: ColumnDef<
    RowDataWithActions<VariableWithoutSensitiveData>,
    unknown
  >[] = [
    {
      accessorKey: 'name',
      size: 480,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} />
      ),
      cell: ({ row }) => (
        <TextWithTooltip tooltipMessage={row.original.name}>
          <span className="block truncate font-mono text-sm">
            {row.original.name}
          </span>
        </TextWithTooltip>
      ),
    },
    ...(isEmbedded
      ? []
      : [
          {
            accessorKey: 'ownerId',
            size: 180,
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('Owner')} />
            ),
            cell: ({ row }) => <OwnerCell ownerId={row.original.ownerId} />,
          } satisfies ColumnDef<
            RowDataWithActions<VariableWithoutSensitiveData>,
            unknown
          >,
        ]),
    {
      accessorKey: 'updated',
      size: 120,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Updated')} />
      ),
      cell: ({ row }) => (
        <FormattedDate
          date={new Date(row.original.updated)}
          className="tabular-nums text-gray-11"
        />
      ),
    },
    {
      id: 'actions',
      size: 48,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <RowMenuTrigger
                aria-label={t('Actions for {name}', {
                  name: row.original.name,
                })}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <RowMenuItem
                icon={Link2}
                onSelect={() => copyReferenceToClipboard(row.original.name)}
              >
                {t('Copy reference')}
              </RowMenuItem>
              <RowMenuItem
                icon={RotateCw}
                disabledReason={editReason}
                onSelect={() => setEditing(row.original)}
              >
                {t('Rotate value')}
              </RowMenuItem>
              <DropdownMenuSeparator />
              <RowMenuItem
                icon={Trash2}
                destructive
                disabledReason={editReason}
                onSelect={() => setDeleting(row.original)}
              >
                {t('Delete')}
              </RowMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const bulkActions: BulkAction<VariableWithoutSensitiveData>[] = useMemo(
    () => [
      {
        render: (_rows, resetSelection) => (
          <>
            {selectedRows.length > 0 && (
              <ConfirmationDeleteDialog
                title={t('deleteVariablesTitle', {
                  count: selectedRows.length,
                })}
                message={t(
                  'Steps that use them will fail when they run. This cannot be undone.',
                )}
                entityName={t('variableCount', {
                  count: selectedRows.length,
                })}
                buttonText={t('deleteVariablesButton', {
                  count: selectedRows.length,
                })}
                successVerb="deleted"
                showToast
                open={showBulkDeleteDialog}
                onOpenChange={setShowBulkDeleteDialog}
                mutationFn={async () => {
                  await deleteVariable(selectedRows.map((row) => row.id));
                  resetSelection();
                  setSelectedRows([]);
                }}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger-11 hover:text-danger-11"
                  disabled={!canWrite}
                  onClick={() => setShowBulkDeleteDialog(true)}
                >
                  <Trash2 className="size-4" />
                  {t('deleteVariablesButton', { count: selectedRows.length })}
                </Button>
              </ConfirmationDeleteDialog>
            )}
          </>
        ),
      },
    ],
    [selectedRows, showBulkDeleteDialog, canWrite, deleteVariable],
  );

  const hasFilters = !!name || ownerEmails.length > 0;
  const isFirstRun =
    !hasFilters &&
    !isLoading &&
    !isError &&
    !cursor &&
    filteredData?.data.length === 0;
  const editReason = canWrite
    ? undefined
    : t('Only members who can edit variables can do this');

  const createButton = (
    <PermissionNeededTooltip hasPermission={canWrite}>
      <Button disabled={!canWrite} onClick={() => setCreateOpen(true)}>
        <PlusIcon size={16} />
        {t('Create variable')}
      </Button>
    </PermissionNeededTooltip>
  );

  return (
    <div className="flex flex-col w-full">
      <ConnectionsPageTop
        view="variables"
        actions={isFirstRun ? undefined : createButton}
        note={
          isFirstRun ? undefined : (
            <div className="flex flex-col gap-1">
              <VariablesExplainer />
              {!canWrite && <ViewOnlyNote />}
            </div>
          )
        }
      />
      <div
        className={cn(
          // The wide Name column gives way to the card layout below md.
          canWrite
            ? 'max-md:[&_tr>*:nth-child(2)]:!w-auto max-md:[&_tr>*:nth-child(2)]:!min-w-0 max-md:[&_tr>*:nth-child(2)]:!max-w-none'
            : 'max-md:[&_tr>*:nth-child(1)]:!w-auto max-md:[&_tr>*:nth-child(1)]:!min-w-0 max-md:[&_tr>*:nth-child(1)]:!max-w-none',
          canWrite
            ? 'max-md:[&_tr>*:nth-child(n+3):not(:last-child)]:hidden'
            : 'max-md:[&_tr>*:nth-child(n+2):not(:last-child)]:hidden',
        )}
      >
        <DataTable
          emptyStateTextTitle={
            hasFilters
              ? t('No variables match these filters')
              : t('No variables yet')
          }
          emptyStateTextDescription=""
          emptyStateIcon={<Variable className="size-5 text-gray-11" />}
          emptyStateAction={
            hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`${location.pathname}?view=variables`)}
              >
                {t('Clear filters')}
              </Button>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <VariablesExplainer />
                {canWrite ? createButton : <ViewOnlyNote />}
              </div>
            )
          }
          columns={columns}
          page={filteredData}
          isLoading={isLoading}
          isError={isError}
          errorStateEntity={t('variables')}
          onRetry={refetch}
          filters={filters}
          selectColumn={canWrite}
          onSelectedRowsChange={setSelectedRows}
          bulkActions={canWrite ? bulkActions : []}
          getRowId={(row) => row.id}
        />
      </div>
      <VariableDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={() => refetch()}
      />
      <VariableDialog
        open={!!editing}
        existing={editing}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(undefined);
          }
        }}
        onSaved={() => {
          refetch();
          setEditing(undefined);
        }}
      />
      <ConfirmationDeleteDialog
        title={t('Delete variable "{name}"?', { name: deleting?.name ?? '' })}
        message={t(
          'Steps that use it will fail when they run. This cannot be undone.',
        )}
        entityName={deleting?.name ?? ''}
        buttonText={t('Delete variable')}
        successVerb="deleted"
        showToast
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(undefined);
          }
        }}
        mutationFn={async () => {
          if (!deleting) return;
          await deleteVariable([deleting.id]);
          setDeleting(undefined);
        }}
      />
    </div>
  );
}

function VariablesExplainer() {
  return (
    <p className="text-sm text-gray-11">
      {t('Values you reuse in flows, like IDs or keys for HTTP steps.')}{' '}
      <Link
        to="/connections"
        className="text-accent-11 underline-offset-4 hover:underline"
      >
        {t('To sign in to an app, create a connection.')}
      </Link>
    </p>
  );
}

export { VariablesPage };
