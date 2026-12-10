import { Permission } from '@activepieces/core-utils';
import { ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowLeft,
  ChevronDown,
  Download,
  FileJson,
  Import,
  Pencil,
  Sheet,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';

import { ActiveUsersWidget } from '@/components/custom/active-users-widget';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import EditableText from '@/components/custom/editable-text';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { useEmbedding } from '@/components/providers/embed-provider';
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
import { PushToGitDialog } from '@/features/project-releases/components/push-to-git-dialog';
import { gitSyncHooks } from '@/features/project-releases/hooks/git-sync-hooks';
import {
  getProjectName,
  projectCollectionUtils,
} from '@/features/projects/stores/project-collection';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { downloadFile } from '@/lib/dom-utils';
import { cn } from '@/lib/utils';

import { tablesApi } from '../api/tables-api';
import { tablesUtils } from '../utils/utils';

import { useRefreshTableState, useTableState } from './ap-table-state-provider';
import { ImportTableDialog } from './import-table-dialog';

const NEAR_LIMIT_RATIO = 0.8;

interface ApTableHeaderProps {
  onBack: () => void;
  lockedBy: { userId: string; userDisplayName: string } | null;
  takeOver: () => void;
  chatMenuItem?: ReactNode;
}

export function ApTableHeader({
  onBack,
  lockedBy,
  takeOver,
  chatMenuItem,
}: ApTableHeaderProps) {
  const { embedState } = useEmbedding();
  const [
    selectedRecords,
    setSelectedRecords,
    isSaving,
    records,
    fields,
    table,
    renameTable,
    deleteRecords,
    lockedByOtherUser,
  ] = useTableState((state) => [
    state.selectedRecords,
    state.setSelectedRecords,
    state.isSaving,
    state.records,
    state.fields,
    state.table,
    state.renameTable,
    state.deleteRecords,
    state.lockedByOtherUser,
  ]);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTableOpen, setDeleteTableOpen] = useState(false);
  const [deleteRecordsOpen, setDeleteRecordsOpen] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const refreshTableState = useRefreshTableState();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { checkAccess } = useAuthorization();
  const hasWritePermission = checkAccess(Permission.WRITE_TABLE);
  const canEdit = hasWritePermission && !lockedByOtherUser;
  const canPushToGit = checkAccess(Permission.WRITE_PROJECT_RELEASE);
  const showPushToGit = gitSyncHooks.useShowPushToGit();
  const selectedCount = selectedRecords.size;
  const tableName = table?.name || t('Untitled');

  const downloadTemplate = async () => {
    const tableTemplate = await tablesApi.getTemplate(table.id);
    downloadFile({
      obj: JSON.stringify(tableTemplate, null, 2),
      fileName: tableTemplate.name,
      extension: 'json',
    });
  };

  const downloadCsv = async () => {
    const exportedTable = await tablesApi.export(table.id);
    tablesUtils.exportTables([exportedTable]);
  };

  const deleteSelectedRecords = async () => {
    const indices = Array.from(selectedRecords).map((row) =>
      records.findIndex((r) => r.uuid === row),
    );
    deleteRecords(indices.map((index) => index.toString()));
    setSelectedRecords(new Set());
  };

  return (
    <header className="@container w-full shrink-0 select-none border-b border-gray-6 bg-gray-1">
      <div className="flex h-12 items-center gap-2 px-2">
        <div className="flex min-w-0 grow items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('Back to tables')}
                onClick={onBack}
              >
                <ArrowLeft className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('Back to tables')}</TooltipContent>
          </Tooltip>
          <nav
            aria-label={t('Breadcrumb')}
            className="flex min-w-0 items-center gap-1 text-sm"
          >
            <button
              type="button"
              onClick={onBack}
              className="min-w-0 max-w-48 truncate rounded-md px-1 text-gray-11 hover:text-gray-12 @max-3xl:hidden"
            >
              {getProjectName(project)}
            </button>
            <span aria-hidden className="text-gray-11 @max-3xl:hidden">
              /
            </span>
            <EditableText
              className="hover:cursor-text truncate text-sm font-medium text-gray-12"
              value={tableName}
              readonly={!canEdit}
              onValueChange={(newName) => renameTable(newName)}
              isEditing={isEditingName && canEdit}
              setIsEditing={setIsEditingName}
              tooltipContent=""
              ariaLabel={t('Table name')}
            />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('Table actions')}
                >
                  <ChevronDown className="size-4 text-gray-11" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                {chatMenuItem}
                <DropdownMenuItem
                  disabled={!canEdit}
                  onSelect={() => setTimeout(() => setIsEditingName(true), 0)}
                >
                  <Pencil className="size-4" />
                  {t('Rename table')}
                </DropdownMenuItem>
                {showPushToGit && (
                  <PermissionNeededTooltip hasPermission={canPushToGit}>
                    <PushToGitDialog type="table" tables={[table]}>
                      <DropdownMenuItem
                        disabled={!canPushToGit}
                        onSelect={(e) => e.preventDefault()}
                      >
                        <UploadCloud className="size-4" />
                        {t('Push to Git')}
                      </DropdownMenuItem>
                    </PushToGitDialog>
                  </PermissionNeededTooltip>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!canEdit}
                  onSelect={() => setDeleteTableOpen(true)}
                  className="text-danger-11 focus:text-danger-11"
                >
                  <Trash2 className="size-4" />
                  {t('Delete table')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>
          <TableMeta
            recordsCount={records.length}
            fieldsCount={fields.length}
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isSaving && (
            <span role="status" className="text-xs text-gray-11 @max-xl:hidden">
              {t('Saving…')}
            </span>
          )}
          {!embedState.hideActiveUsers && (
            <div className="@max-4xl:hidden">
              <ActiveUsersWidget resourceId={table.id} />
            </div>
          )}
          {selectedCount > 0 ? (
            <>
              <span className="text-sm text-gray-12 tabular-nums">
                {selectedCount === records.length
                  ? t('All records selected')
                  : t('{count, plural, =1 {1 selected} other {# selected}}', {
                      count: selectedCount,
                    })}
              </span>
              <PermissionNeededTooltip hasPermission={canEdit}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canEdit}
                  onClick={() => setDeleteRecordsOpen(true)}
                  className="text-danger-11"
                >
                  <Trash2 className="size-4" />
                  <span className="@max-xl:hidden">{t('Delete records')}</span>
                </Button>
              </PermissionNeededTooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('Clear selection')}
                    onClick={() => setSelectedRecords(new Set())}
                  >
                    <X className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {t('Clear selection')}
                </TooltipContent>
              </Tooltip>
            </>
          ) : (
            <>
              <PermissionNeededTooltip hasPermission={canEdit}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canEdit}
                  onClick={() => setImportOpen(true)}
                  aria-label={t('Import')}
                >
                  <Import className="size-4" />
                  <span className="@max-xl:hidden">{t('Import')}</span>
                </Button>
              </PermissionNeededTooltip>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" aria-label={t('Export')}>
                    <Download className="size-4" />
                    <span className="@max-xl:hidden">{t('Export')}</span>
                    <ChevronDown className="size-4 text-gray-11 @max-xl:hidden" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuItem onSelect={downloadCsv}>
                    <Sheet className="size-4" />
                    {t('Download CSV')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={downloadTemplate}>
                    <FileJson className="size-4" />
                    {t('Download JSON template')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </div>

      {lockedBy ? (
        <div
          role="status"
          className="flex min-h-10 items-center gap-3 border-t border-gray-6 bg-gray-2 px-4 text-sm text-gray-11"
        >
          <span className="min-w-0 truncate">
            {lockedBy.userId === authenticationSession.getCurrentUserId()
              ? t('Open for editing in another tab or window')
              : t('{name} is editing', { name: lockedBy.userDisplayName })}
            {' · '}
            {t('View only')}
          </span>
          {hasWritePermission && (
            <Button
              variant="outline"
              size="xs"
              className="shrink-0"
              onClick={takeOver}
            >
              {t('Take over')}
            </Button>
          )}
        </div>
      ) : (
        !hasWritePermission && (
          <div
            role="status"
            className="flex min-h-10 items-center border-t border-gray-6 bg-gray-2 px-4 text-sm text-gray-11"
          >
            {t('View only · Ask a project admin to edit')}
          </div>
        )
      )}

      <ImportTableDialog
        open={importOpen}
        setIsOpen={setImportOpen}
        showTrigger={false}
        tableId={table.id}
        onImportSuccess={({ importedRecordsCount }) => {
          refreshTableState();
          if (importedRecordsCount > 0) {
            toast.success(
              t('recordsImported', { count: importedRecordsCount }),
            );
          }
        }}
      />
      <ConfirmationDeleteDialog
        open={deleteTableOpen}
        onOpenChange={setDeleteTableOpen}
        title={t('Delete table "{name}"?', { name: tableName })}
        message={t(
          '{count, plural, =0 {The table and its fields are deleted. Flows that use this table will fail.} =1 {The table and its 1 record are deleted. Flows that use this table will fail.} other {The table and its # records are deleted. Flows that use this table will fail.}}',
          { count: records.length },
        )}
        buttonText={t('Delete table')}
        confirmText={tableName}
        mutationFn={async () => {
          await tablesApi.delete(table.id);
          onBack();
        }}
      />
      <ConfirmationDeleteDialog
        open={deleteRecordsOpen}
        onOpenChange={setDeleteRecordsOpen}
        title={t(
          '{count, plural, =1 {Delete 1 record?} other {Delete # records?}}',
          { count: selectedCount },
        )}
        message={t("This can't be undone.")}
        buttonText={t('Delete records')}
        mutationFn={deleteSelectedRecords}
      />
    </header>
  );
}

function TableMeta({
  recordsCount,
  fieldsCount,
}: {
  recordsCount: number;
  fieldsCount: number;
}) {
  const { data: maxRecords } = flagsHooks.useFlag<number>(
    ApFlagId.MAX_RECORDS_PER_TABLE,
  );
  const { data: maxFields } = flagsHooks.useFlag<number>(
    ApFlagId.MAX_FIELDS_PER_TABLE,
  );
  const recordsNearLimit =
    !!maxRecords && recordsCount >= maxRecords * NEAR_LIMIT_RATIO;
  const fieldsNearLimit =
    !!maxFields && fieldsCount >= maxFields * NEAR_LIMIT_RATIO;
  const records = recordsNearLimit
    ? t('{current} of {limit} records', {
        current: recordsCount.toLocaleString(),
        limit: maxRecords?.toLocaleString(),
      })
    : t('{count, plural, =1 {1 record} other {# records}}', {
        count: recordsCount,
      });
  const fields = fieldsNearLimit
    ? t('{current} of {limit} fields', {
        current: fieldsCount,
        limit: maxFields,
      })
    : t('{count, plural, =1 {1 field} other {# fields}}', {
        count: fieldsCount,
      });
  return (
    <p className="ml-2 shrink-0 text-xs text-gray-11 tabular-nums @max-xl:hidden">
      <span className={cn(recordsNearLimit && 'text-warning-11')}>
        {records}
      </span>
      {' · '}
      <span className={cn(fieldsNearLimit && 'text-warning-11')}>{fields}</span>
    </p>
  );
}
