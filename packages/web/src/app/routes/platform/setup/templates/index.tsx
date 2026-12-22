import { Template, TemplateType } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { FileText, Pencil, Trash, Tag, Clock, Puzzle } from 'lucide-react';
import { useMemo } from 'react';
import { Trans } from 'react-i18next';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
  adminPageResources,
} from '@/app/components/admin';
import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { RowDataWithActions, BulkAction } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { FormattedDate } from '@/components/custom/formatted-date';
import { PlusIcon } from '@/components/icons/plus';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { PieceIconList } from '@/features/pieces';
import {
  templateKeys,
  templatesApi,
  templatesMutations,
} from '@/features/templates';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import {
  bulkDeleteFailureToast,
  sharedFailureReason,
} from '@/lib/bulk-delete-failure-toast';

import { sampleData } from '../../sample-data';

import { CreateTemplateDialog } from './create-template-dialog';
import { ShowOfficialTemplatesSwitch } from './show-official-templates-switch';
import { UpdateTemplateDialog } from './update-template-dialog';

const PlatformTemplatesPage = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const isSample = !platform.plan.manageTemplatesEnabled;
  const {
    data,
    isLoading,
    isLoadingError: isError,
    refetch,
  } = useQuery({
    queryKey: [...templateKeys.all, 'platform'],
    staleTime: 0,
    queryFn: () => templatesApi.list({ type: TemplateType.CUSTOM }),
  });
  const templatesPage = isSample ? sampleData.templatesPage() : data;
  const newestFirst = templatesPage && {
    ...templatesPage,
    data: [...templatesPage.data].sort(
      (a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id),
    ),
  };

  const bulkDeleteMutation = templatesMutations.useBulkDeleteTemplates({
    onSuccess: (result) => {
      refetch();
      if (result.done.length === 0) {
        return;
      }
      if (result.failed.length > 0) {
        bulkDeleteFailureToast({
          title: (
            <Trans
              i18nKey="<b>{failed} of {total} templates</b> couldn't be deleted"
              values={{
                failed: result.failed.length,
                total: result.done.length + result.failed.length,
              }}
              components={{ b: <span className="font-semibold" /> }}
            />
          ),
          failed: result.failed,
        });
        return;
      }
    },
  });

  const columnsWithCheckbox: ColumnDef<RowDataWithActions<Template>>[] = [
    {
      id: 'select',
      accessorKey: 'select',
      size: 40,
      minSize: 40,
      maxSize: 40,
      header: ({ table }) => (
        <Checkbox
          checked={
            table.getRowModel().rows.length > 0 &&
            table.getRowModel().rows.every((row) => row.getIsSelected())
          }
          onCheckedChange={(value) => table.toggleAllRowsSelected(!!value)}
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
        />
      ),
    },
    {
      accessorKey: 'name',
      size: 200,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('Name')} icon={Tag} />
      ),
      cell: ({ row }) => {
        return <div className="text-left">{row.original.name}</div>;
      },
    },
    {
      accessorKey: 'createdAt',
      size: 150,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Created')}
          icon={Clock}
        />
      ),
      cell: ({ row }) => {
        return (
          <div className="text-left">
            <FormattedDate date={new Date(row.original.created)} />
          </div>
        );
      },
    },
    {
      accessorKey: 'pieces',
      size: 100,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('Pieces')}
          icon={Puzzle}
        />
      ),
      cell: ({ row }) => {
        const trigger = row.original.flows?.[0]?.trigger;
        if (!trigger) return null;
        return <PieceIconList trigger={trigger} maxNumberOfIconsToShow={2} />;
      },
    },
  ];

  const bulkActions: BulkAction<Template>[] = useMemo(
    () => [
      {
        render: (
          selectedRows: RowDataWithActions<Template>[],
          resetSelection: (keepIds?: string[]) => void,
        ) => (
          <div onClick={(e) => e.stopPropagation()}>
            <ConfirmationDeleteDialog
              errorTitle={t("Couldn't delete templates")}
              buttonText={t('Delete')}
              pendingText={t('Deleting…')}
              title={t('Delete Templates')}
              message={t(
                'Are you sure you want to delete the selected templates?',
              )}
              entityName={t('Templates')}
              controlId={AdminControl.TEMPLATES_DELETE_CONFIRM}
              mutationFn={async () => {
                const result = await bulkDeleteMutation.mutateAsync(
                  selectedRows,
                );
                if (result.done.length === 0 && result.failed.length > 0) {
                  const reason = sharedFailureReason(result.failed);
                  throw reason ? new Error(reason) : result.failed[0].error;
                }
                resetSelection(result.failed.map(({ item }) => item.id));
              }}
            >
              {selectedRows.length > 0 && (
                <Button
                  {...adminControl(AdminControl.TEMPLATES_DELETE_OPEN)}
                  variant="ghost"
                  size="sm"
                  className="text-danger-11 hover:text-danger-11"
                >
                  <Trash className="mr-1 w-4" />
                  {t('Delete')}
                </Button>
              )}
            </ConfirmationDeleteDialog>
          </div>
        ),
      },
    ],
    [bulkDeleteMutation],
  );

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Templates')}
        description={t(
          'Convert the most common automations into reusable templates',
        )}
        resources={adminPageResources.templates}
      >
        <CreateTemplateDialog onDone={() => refetch()}>
          <AnimatedIconButton
            {...adminControl(AdminControl.TEMPLATES_NEW_OPEN)}
            icon={PlusIcon}
            iconSize={16}
          >
            {t('New Template')}
          </AnimatedIconButton>
        </CreateTemplateDialog>
      </AdminPageHeader>
      {!isSample && <ShowOfficialTemplatesSwitch />}
      <AdminDataTable
        emptyStateTextTitle={t('No templates found')}
        emptyStateTextDescription={t(
          'Create a template for your user to inspire them',
        )}
        emptyStateIcon={<FileText />}
        columns={columnsWithCheckbox}
        getRowId={(template) => template.id}
        page={newestFirst}
        pageInBrowser
        hideFooterUntilNeeded
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('templates')}
        onRetry={refetch}
        bulkActions={bulkActions}
        actions={[
          (row) => {
            return (
              <div className="flex items-end justify-end">
                <Tooltip>
                  <TooltipTrigger>
                    <UpdateTemplateDialog
                      onDone={() => refetch()}
                      template={row}
                    >
                      <Button
                        {...adminControl(AdminControl.TEMPLATES_EDIT_OPEN)}
                        variant="ghost"
                        size="icon-sm"
                      >
                        <Pencil className="size-4" />
                      </Button>
                    </UpdateTemplateDialog>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">
                    {t('Edit template')}
                  </TooltipContent>
                </Tooltip>
              </div>
            );
          },
        ]}
      />
    </AdminPage>
  );
};

export { PlatformTemplatesPage };
