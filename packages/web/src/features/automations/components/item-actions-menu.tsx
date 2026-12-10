import { Permission } from '@activepieces/core-utils';
import { FlowVersionState } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowRightLeft,
  Copy,
  Download,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Share2,
  Trash2,
  UploadCloud,
  User,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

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
import { ChangeOwnerDialog } from '@/features/flows/components/change-owner-dialog';
import { ShareTemplateDialog } from '@/features/flows/components/share-template-dialog';
import { projectMembersHooks } from '@/features/members';
import { PublishedNeededTooltip } from '@/features/project-releases/components/published-tooltip';
import { PushToGitDialog } from '@/features/project-releases/components/push-to-git-dialog';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { ListItem } from '../lib/types';

export const ItemActionsMenu = ({
  item,
  onRename,
  onMove,
  onDuplicate,
  onExport,
  onDelete,
  onOwnerChange,
  onMoveToProject,
  isDuplicating,
}: {
  item: ListItem;
  onRename: () => void;
  onMove: () => void;
  onDuplicate: () => void;
  onExport: () => void;
  onDelete: () => void;
  onOwnerChange: () => void;
  onMoveToProject: () => void;
  isDuplicating: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const { embedState } = useEmbedding();
  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(WRITE_PERMISSION[item.type]);
  const { data: allProjects } = projectCollectionUtils.useAll();
  const showMoveToProject =
    item.type === 'agent' && (allProjects ?? []).length > 1;
  const canMove = canWrite && checkAccess(Permission.WRITE_FOLDER);
  const { projectMembers } = projectMembersHooks.useProjectMembers();

  const showDuplicate = item.type === 'flow' && !embedState.hideDuplicateFlow;
  const showMove = !embedState.hideFolders;
  const showExport =
    item.type === 'table' ||
    (item.type === 'flow' && !embedState.hideExportAndImportFlow);
  const showFlowExtras = item.type === 'flow' && !embedState.isEmbedded;
  const showChangeOwner = showFlowExtras && (projectMembers?.length ?? 0) > 0;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          className="relative z-10 text-gray-11"
          aria-label={t('Actions for {name}', { name: item.name })}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <GatedItem
          hasPermission={canWrite}
          icon={<Pencil />}
          label={renameLabel(item)}
          onSelect={onRename}
        />
        {showDuplicate && (
          <GatedItem
            hasPermission={canWrite}
            icon={<Copy />}
            label={isDuplicating ? t('Duplicating…') : t('Duplicate')}
            disabled={isDuplicating}
            onSelect={onDuplicate}
          />
        )}
        {showMove && (
          <GatedItem
            hasPermission={canMove}
            icon={<FolderInput />}
            label={t('Move to folder')}
            onSelect={onMove}
          />
        )}
        {showMoveToProject && (
          <GatedItem
            hasPermission={canWrite}
            icon={<ArrowRightLeft />}
            label={t('Move to another project')}
            onSelect={onMoveToProject}
          />
        )}
        {showExport && (
          <DropdownMenuItem onSelect={onExport}>
            <Download />
            {t('Export')}
          </DropdownMenuItem>
        )}
        {item.type === 'flow' && showFlowExtras && (
          <PermissionNeededTooltip hasPermission={canWrite}>
            <ShareTemplateDialog
              flowId={item.id}
              flowVersionId={item.data.version.id}
            >
              <DropdownMenuItem
                disabled={!canWrite}
                onSelect={(e) => e.preventDefault()}
              >
                <Share2 />
                {t('Share as template')}
              </DropdownMenuItem>
            </ShareTemplateDialog>
          </PermissionNeededTooltip>
        )}
        {item.type === 'flow' && (
          <PushToGitDialog type="flow" flows={[item.data]}>
            <PublishedNeededTooltip allowPush={isPushable(item)}>
              <DropdownMenuItem
                disabled={!isPushable(item)}
                onSelect={(e) => e.preventDefault()}
              >
                <UploadCloud />
                {t('Push to Git')}
              </DropdownMenuItem>
            </PublishedNeededTooltip>
          </PushToGitDialog>
        )}
        {item.type === 'flow' && showChangeOwner && (
          <PermissionNeededTooltip hasPermission={canWrite}>
            <ChangeOwnerDialog flow={item.data} onOwnerChange={onOwnerChange}>
              <DropdownMenuItem
                disabled={!canWrite}
                onSelect={(e) => e.preventDefault()}
              >
                <User />
                {t('Change owner')}
              </DropdownMenuItem>
            </ChangeOwnerDialog>
          </PermissionNeededTooltip>
        )}
        <DropdownMenuSeparator />
        <GatedItem
          hasPermission={canWrite}
          icon={<Trash2 />}
          label={deleteLabel(item)}
          onSelect={onDelete}
          destructive
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

function GatedItem({
  hasPermission,
  icon,
  label,
  onSelect,
  disabled = false,
  destructive = false,
}: {
  hasPermission: boolean;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <PermissionNeededTooltip hasPermission={hasPermission}>
      <DropdownMenuItem
        variant={destructive ? 'destructive' : 'default'}
        disabled={!hasPermission || disabled}
        onSelect={onSelect}
      >
        {icon}
        {label}
      </DropdownMenuItem>
    </PermissionNeededTooltip>
  );
}

function renameLabel(item: ListItem): string {
  switch (item.type) {
    case 'flow':
      return t('Rename flow');
    case 'table':
      return t('Rename table');
    case 'agent':
      return t('Rename agent');
  }
}

function deleteLabel(item: ListItem): string {
  switch (item.type) {
    case 'flow':
      return t('Delete flow');
    case 'table':
      return t('Delete table');
    case 'agent':
      return t('Delete agent');
  }
}

function isPushable(item: ListItem): boolean {
  return (
    item.type === 'flow' &&
    item.data.publishedVersionId !== null &&
    item.data.version.state === FlowVersionState.LOCKED
  );
}

const WRITE_PERMISSION = {
  flow: Permission.WRITE_FLOW,
  table: Permission.WRITE_TABLE,
  agent: Permission.WRITE_AGENT,
} as const;
