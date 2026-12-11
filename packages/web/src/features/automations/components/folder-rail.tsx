import { FolderDto } from '@activepieces/shared';
import { t } from 'i18next';
import {
  Folder,
  FolderMinus,
  LayoutList,
  Link,
  MoreHorizontal,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { ReactNode } from 'react';

import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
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
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { AutomationsKind, FolderView } from '../lib/types';
import { automationsUtils } from '../lib/utils';

export const FolderRail = ({
  kind,
  folders,
  folderCounts,
  isLoading,
  view,
  onViewChange,
  canWriteFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: FolderRailProps) => {
  const fixedViews = fixedViewOptions(kind);

  return (
    <nav
      aria-label={t('Folders')}
      className="hidden w-56 shrink-0 flex-col gap-1 pr-4 @6xl/page:flex"
    >
      {fixedViews.map((option) => (
        <RailRow
          key={option.value}
          label={option.label}
          icon={option.icon}
          selected={automationsUtils.isSameView(option.view, view)}
          onSelect={() => onViewChange(option.view)}
        />
      ))}
      <div className="my-2 h-px bg-gray-6" role="separator" />
      {isLoading
        ? Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex h-8 items-center px-2">
              <Skeleton className="h-4 w-32" />
            </div>
          ))
        : folders.map((folder) => (
            <RailRow
              key={folder.id}
              label={folder.displayName}
              icon={<Folder className="size-4" />}
              count={folderCounts.get(folder.id) ?? 0}
              selected={view.type === 'folder' && view.folderId === folder.id}
              onSelect={() =>
                onViewChange({ type: 'folder', folderId: folder.id })
              }
              menu={
                <FolderActionsMenu
                  folder={folder}
                  canWriteFolder={canWriteFolder}
                  onRename={() => onRenameFolder(folder)}
                  onDelete={() => onDeleteFolder(folder)}
                >
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t('Actions for folder {name}', {
                      name: folder.displayName,
                    })}
                    className="text-gray-11"
                  >
                    <MoreHorizontal />
                  </Button>
                </FolderActionsMenu>
              }
            />
          ))}
      <PermissionNeededTooltip hasPermission={canWriteFolder}>
        <button
          type="button"
          aria-disabled={!canWriteFolder}
          onClick={() => canWriteFolder && onCreateFolder()}
          className={cn(
            ROW_BASE,
            'w-full text-gray-11',
            canWriteFolder
              ? 'hover:bg-gray-3 hover:text-gray-12'
              : 'cursor-not-allowed opacity-50',
          )}
        >
          <Plus className="size-4 shrink-0" />
          {t('Create folder')}
        </button>
      </PermissionNeededTooltip>
    </nav>
  );
};

export const FolderSelect = ({
  kind,
  folders,
  folderCounts,
  view,
  onViewChange,
  canWriteFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: FolderRailProps) => {
  const selectedFolder =
    view.type === 'folder'
      ? folders.find((folder) => folder.id === view.folderId)
      : undefined;

  return (
    <div className="flex w-full items-center gap-2 sm:w-auto @6xl/page:hidden">
      <Select
        value={automationsUtils.folderViewToParam(view) ?? ALL_VALUE}
        onValueChange={(value) =>
          onViewChange(
            automationsUtils.parseFolderView(
              value === ALL_VALUE ? null : value,
            ),
          )
        }
      >
        <SelectTrigger
          size="sm"
          className="min-w-0 flex-1 sm:w-64 sm:flex-none"
          aria-label={t('Folder')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {fixedViewOptions(kind).map((option) => (
            <SelectItem
              key={option.value}
              value={
                automationsUtils.folderViewToParam(option.view) ?? ALL_VALUE
              }
            >
              {option.icon}
              {option.label}
            </SelectItem>
          ))}
          {folders.length > 0 && <SelectSeparator />}
          {folders.map((folder) => (
            <SelectItem key={folder.id} value={folder.id}>
              <Folder className="size-4" />
              <span className="truncate">{folder.displayName}</span>
              <span className="text-gray-11 tabular-nums">
                {folderCounts.get(folder.id) ?? 0}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FolderActionsMenu
        folder={selectedFolder}
        canWriteFolder={canWriteFolder}
        onCreate={onCreateFolder}
        onRename={() => selectedFolder && onRenameFolder(selectedFolder)}
        onDelete={() => selectedFolder && onDeleteFolder(selectedFolder)}
      >
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={t('Folder actions')}
        >
          <MoreHorizontal />
        </Button>
      </FolderActionsMenu>
    </div>
  );
};

function RailRow({
  label,
  icon,
  count,
  selected,
  onSelect,
  menu,
}: {
  label: string;
  icon: ReactNode;
  count?: number;
  selected: boolean;
  onSelect: () => void;
  menu?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'group relative flex h-8 items-center rounded-md transition-colors duration-(--dur-micro) ease-(--ease-ap-out)',
        selected ? 'bg-gray-4 text-gray-12' : 'text-gray-11 hover:bg-gray-3',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'page' : undefined}
        className={cn(
          ROW_BASE,
          'min-w-0 flex-1 hover:text-gray-12',
          selected && 'text-gray-12',
          menu && 'pr-1',
        )}
      >
        <span className="shrink-0">{icon}</span>
        <TextWithTooltip tooltipMessage={label}>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        </TextWithTooltip>
        {count !== undefined && (
          <span className="ml-auto shrink-0 text-xs text-gray-11 tabular-nums">
            {count}
          </span>
        )}
      </button>
      {menu && <div className="shrink-0 pr-1">{menu}</div>}
    </div>
  );
}

function FolderActionsMenu({
  folder,
  canWriteFolder,
  onCreate,
  onRename,
  onDelete,
  children,
}: {
  folder: FolderDto | undefined;
  canWriteFolder: boolean;
  onCreate?: () => void;
  onRename: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {onCreate && (
          <PermissionNeededTooltip hasPermission={canWriteFolder}>
            <DropdownMenuItem disabled={!canWriteFolder} onSelect={onCreate}>
              <Plus />
              {t('Create folder')}
            </DropdownMenuItem>
          </PermissionNeededTooltip>
        )}
        {folder && (
          <>
            {onCreate && <DropdownMenuSeparator />}
            <PermissionNeededTooltip hasPermission={canWriteFolder}>
              <DropdownMenuItem disabled={!canWriteFolder} onSelect={onRename}>
                <Pencil />
                {t('Rename folder')}
              </DropdownMenuItem>
            </PermissionNeededTooltip>
            <DropdownMenuItem
              onSelect={() =>
                clipboardUtils.copy({ value: folderLink(folder.id) })
              }
            >
              <Link />
              {t('Copy link')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <PermissionNeededTooltip hasPermission={canWriteFolder}>
              <DropdownMenuItem
                variant="destructive"
                disabled={!canWriteFolder}
                onSelect={onDelete}
              >
                <Trash2 />
                {t('Delete folder')}
              </DropdownMenuItem>
            </PermissionNeededTooltip>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function fixedViewOptions(kind: AutomationsKind) {
  return [
    {
      value: 'all',
      view: { type: 'all' } satisfies FolderView,
      label: allLabel(kind),
      icon: <LayoutList className="size-4" />,
    },
    {
      value: 'favorites',
      view: { type: 'favorites' } satisfies FolderView,
      label: t('Favorites'),
      icon: <Star className="size-4" />,
    },
    {
      value: 'none',
      view: { type: 'none' } satisfies FolderView,
      label: t('No folder'),
      icon: <FolderMinus className="size-4" />,
    },
  ];
}

function allLabel(kind: AutomationsKind): string {
  switch (kind) {
    case 'flow':
      return t('All flows');
    case 'table':
      return t('All tables');
    case 'agent':
      return t('All agents');
  }
}

function folderLink(folderId: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('folder', folderId);
  return url.toString();
}

const ROW_BASE =
  'flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-gray-9';
const ALL_VALUE = 'all';

type FolderRailProps = {
  kind: AutomationsKind;
  folders: FolderDto[];
  folderCounts: Map<string, number>;
  isLoading: boolean;
  view: FolderView;
  onViewChange: (view: FolderView) => void;
  canWriteFolder: boolean;
  onCreateFolder: () => void;
  onRenameFolder: (folder: FolderDto) => void;
  onDeleteFolder: (folder: FolderDto) => void;
};
