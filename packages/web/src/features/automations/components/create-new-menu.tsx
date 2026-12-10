import { t } from 'i18next';
import {
  FolderPlus,
  Loader2,
  Sparkles,
  Table2,
  Upload,
  Workflow,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { useEmbedding } from '@/components/providers/embed-provider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { AutomationsKind } from '../lib/types';

export const CreateNewMenu = ({
  children,
  kind,
  scope = 'root',
  align = 'end',
  userHasPermissionToWriteFlow,
  userHasPermissionToWriteTable,
  userHasPermissionToWriteFolder,
  isCreatingFlow = false,
  isCreatingTable = false,
  onCreateFlow,
  onCreateTable,
  onCreateFolder,
  onImportFlow,
  onImportTable,
  onSelectTemplate,
  onOpenChange,
}: CreateNewMenuProps) => {
  const { embedState } = useEmbedding();
  const [isOpen, setIsOpen] = useState(false);

  const busy = isCreatingFlow || isCreatingTable;
  const showFolder = scope === 'root' && !embedState.hideFolders;
  const showImport =
    kind === 'table'
      ? scope === 'folder' || !embedState.hideExportAndImportFlow
      : !embedState.hideExportAndImportFlow;
  const canWrite =
    kind === 'flow'
      ? userHasPermissionToWriteFlow
      : userHasPermissionToWriteTable;

  return (
    <DropdownMenu
      open={isOpen}
      onOpenChange={(next) => {
        if (busy && !next) return;
        setIsOpen(next);
        onOpenChange?.(next);
      }}
    >
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-52">
        {kind === 'flow' ? (
          <>
            <MenuItem
              hasPermission={canWrite}
              disabled={busy}
              loading={isCreatingFlow}
              icon={<Workflow className="size-4" />}
              label={t('Create flow')}
              onSelect={onCreateFlow}
            />
            {scope === 'root' && onSelectTemplate && (
              <MenuItem
                hasPermission={canWrite}
                disabled={busy}
                icon={<Sparkles className="size-4" />}
                label={t('Start from template')}
                onSelect={onSelectTemplate}
                closeOnSelect
              />
            )}
            {showImport && (
              <MenuItem
                hasPermission={canWrite}
                disabled={busy}
                icon={<Upload className="size-4" />}
                label={t('Import flow')}
                onSelect={onImportFlow}
                closeOnSelect
              />
            )}
          </>
        ) : (
          <>
            <MenuItem
              hasPermission={canWrite}
              disabled={busy}
              loading={isCreatingTable}
              icon={<Table2 className="size-4" />}
              label={t('Create table')}
              onSelect={onCreateTable}
            />
            {showImport && (
              <MenuItem
                hasPermission={canWrite}
                disabled={busy}
                icon={<Upload className="size-4" />}
                label={t('Import table')}
                onSelect={onImportTable}
                closeOnSelect
              />
            )}
          </>
        )}
        {showFolder && onCreateFolder && (
          <>
            <DropdownMenuSeparator />
            <MenuItem
              hasPermission={userHasPermissionToWriteFolder}
              disabled={busy}
              icon={<FolderPlus className="size-4" />}
              label={t('Create folder')}
              onSelect={onCreateFolder}
              closeOnSelect
            />
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

function MenuItem({
  hasPermission,
  disabled,
  loading = false,
  icon,
  label,
  onSelect,
  closeOnSelect = false,
}: {
  hasPermission: boolean;
  disabled: boolean;
  loading?: boolean;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
  closeOnSelect?: boolean;
}) {
  return (
    <PermissionNeededTooltip hasPermission={hasPermission}>
      <DropdownMenuItem
        disabled={!hasPermission || disabled}
        onSelect={(event) => {
          if (!closeOnSelect) event.preventDefault();
          onSelect();
        }}
      >
        {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
        {loading ? t('Creating…') : label}
      </DropdownMenuItem>
    </PermissionNeededTooltip>
  );
}

type CreateNewMenuProps = {
  children: ReactNode;
  kind: AutomationsKind;
  scope?: 'root' | 'folder';
  align?: 'start' | 'end' | 'center';
  userHasPermissionToWriteFlow: boolean;
  userHasPermissionToWriteTable: boolean;
  userHasPermissionToWriteFolder: boolean;
  isCreatingFlow?: boolean;
  isCreatingTable?: boolean;
  onCreateFlow: () => void;
  onCreateTable: () => void;
  onCreateFolder?: () => void;
  onImportFlow: () => void;
  onImportTable: () => void;
  onSelectTemplate?: () => void;
  onOpenChange?: (open: boolean) => void;
};

export type CreateInFolderKind =
  | 'flow'
  | 'table'
  | 'agent'
  | 'import-flow'
  | 'import-table';
