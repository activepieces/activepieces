import { isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import EditableText from '@/components/custom/editable-text';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { cn } from '@/lib/utils';

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';

import { TableV2SaveStatusPill } from './table-v2-save-status-pill';

export function TableV2Header({
  tableExternalId,
  tableName,
  isLoading,
}: {
  tableExternalId: string;
  tableName: string | undefined;
  isLoading: boolean;
}) {
  const { project } = projectCollectionUtils.useCurrentProject();
  const canEditTable = tablesV2Hooks.useCanEditTable();
  const saveStatus = tablesV2Hooks.useSaveStatus({ tableExternalId });
  const renameTable = tablesV2Hooks.useRenameTable({ tableExternalId });
  const deleteTable = tablesV2Hooks.useDeleteTable({ tableExternalId });
  const [isRenaming, setIsRenaming] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbLink asChild className="truncate text-sm">
              <Link
                to={authenticationSession.appendProjectRoutePrefix(
                  routesThatRequireProjectId.automations,
                )}
              >
                {getProjectName(project)}
              </Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem className="min-w-16">
            <BreadcrumbPage
              className="min-w-0"
              role={undefined}
              aria-disabled={undefined}
            >
              {isNil(tableName) ? (
                isLoading && <Skeleton className="h-5 w-32" />
              ) : (
                <h1
                  className={cn(
                    'relative flex min-w-0 items-center gap-1 rounded-md px-1 text-sm',
                    { 'max-w-[500px]': !isRenaming || !canEditTable },
                  )}
                  data-testid="table-v2-name"
                >
                  <EditableText
                    className="hover:cursor-text"
                    value={tableName}
                    readonly={!canEditTable}
                    onValueChange={(name) => renameTable.mutate(name)}
                    isEditing={isRenaming && canEditTable}
                    setIsEditing={setIsRenaming}
                    tooltipContent=""
                    ariaLabel={t('Table name')}
                  />
                  <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        data-testid="table-v2-name-menu"
                        aria-label={t('Actions')}
                      >
                        <ChevronDown className="h-4 w-4 text-gray-11" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className="w-48"
                      noAnimationOnOut={true}
                      onCloseAutoFocus={(event) => event.preventDefault()}
                    >
                      <DropdownMenuItem
                        disabled={!canEditTable}
                        onSelect={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setIsMenuOpen(false);
                          setIsRenaming(true);
                        }}
                      >
                        <Pencil className="size-4" />
                        {t('Rename')}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={!canEditTable}
                        onSelect={() => setIsDeleteDialogOpen(true)}
                      >
                        <Trash2 className="size-4" />
                        {t('Delete table')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </h1>
              )}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <TableV2SaveStatusPill status={saveStatus} />
      {!isNil(tableName) && (
        <ConfirmationDeleteDialog
          open={isDeleteDialogOpen}
          onOpenChange={setIsDeleteDialogOpen}
          title={t('Delete "{name}"?', { name: tableName })}
          message={t(
            "This permanently deletes the table and all of its records. Flows that use this table will stop working. You can't undo this.",
          )}
          entityName={t('table')}
          buttonText={t('Delete table')}
          mutationFn={() => deleteTable.mutateAsync()}
          onError={() => undefined}
        />
      )}
    </div>
  );
}
