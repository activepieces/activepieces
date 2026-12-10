import { Permission } from '@activepieces/core-utils';
import {
  ApFlagId,
  FlowOperationType,
  FlowVersion,
  FlowVersionState,
  GitBranchType,
  PopulatedFlow,
  supportUrl,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  CircleHelp,
  Copy,
  CornerUpLeft,
  Download,
  Import,
  Pencil,
  Plug,
  Share2,
  Trash2,
  Undo2,
  UploadCloud,
  User,
} from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';

import { ChatMenuItem } from '@/app/components/chat-panel/chat-menu-item';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { LoadingSpinner } from '@/components/custom/spinner';
import { useEmbedding } from '@/components/providers/embed-provider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { MoveToFolderDialog } from '@/features/automations/components/move-to-folder-dialog';
import { flowHooks, flowsApi } from '@/features/flows';
import { ChangeOwnerDialog } from '@/features/flows/components/change-owner-dialog';
import { ImportFlowDialog } from '@/features/flows/components/import-flow-dialog';
import { ShareTemplateDialog } from '@/features/flows/components/share-template-dialog';
import { foldersHooks } from '@/features/folders';
import { projectMembersHooks } from '@/features/members';
import { gitSyncHooks } from '@/features/project-releases';
import { PublishedNeededTooltip } from '@/features/project-releases/components/published-tooltip';
import { PushToGitDialog } from '@/features/project-releases/components/push-to-git-dialog';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { useNewWindow } from '@/lib/navigation-utils';

const FlowActionMenu: React.FC<FlowActionMenuProps> = ({
  flow,
  flowVersion,
  children,
  readonly,
  onRename,
  onMoveTo,
  onDelete,
  onConnectionsClick,
  onDiscardChangesClick,
  savePendingEdits,
}) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const openNewWindow = useNewWindow();
  const { gitSync } = gitSyncHooks.useGitSync(
    authenticationSession.getProjectId()!,
    platform.plan.environmentsEnabled,
  );
  const { data: showSupport } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );
  const { checkAccess } = useAuthorization();
  const userHasPermissionToWriteFolder = checkAccess(Permission.WRITE_FOLDER);
  const userHasPermissionToUpdateFlow = checkAccess(Permission.WRITE_FLOW);
  const userHasPermissionToPushToGit = checkAccess(
    Permission.WRITE_PROJECT_RELEASE,
  );

  const { embedState } = useEmbedding();
  const isDevelopmentBranch =
    gitSync && gitSync.branchType === GitBranchType.DEVELOPMENT;
  const [open, setOpen] = useState(false);
  const allowPush =
    flow.publishedVersionId !== null &&
    flow.version.state === FlowVersionState.LOCKED;
  const { projectMembers } = projectMembersHooks.useProjectMembers();
  const hasProjectMembers = projectMembers && projectMembers.length > 0;

  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [folderToMoveId, setFolderToMoveId] = useState('');
  const { folders } = foldersHooks.useFolders();

  const { mutate: moveFlow, isPending: isMovePending } = useMutation({
    mutationFn: async () =>
      flowsApi.update(flow.id, {
        type: FlowOperationType.CHANGE_FOLDER,
        request: { folderId: folderToMoveId },
      }),
    onSuccess: () => {
      setIsMoveOpen(false);
      onMoveTo(folderToMoveId);
      toast.success(t('Moved flow successfully'));
    },
  });

  const { mutate: duplicateFlow, isPending: isDuplicatePending } = useMutation({
    mutationFn: async () => {
      const displayName = `${flowVersion.displayName} - Copy`;
      const createdFlow = await flowsApi.create({
        displayName,
        projectId: authenticationSession.getProjectId()!,
        folderId: flow.folderId ?? undefined,
      });
      return flowsApi.update(createdFlow.id, {
        type: FlowOperationType.IMPORT_FLOW,
        request: {
          displayName,
          trigger: flowVersion.trigger,
          schemaVersion: flowVersion.schemaVersion,
          notes: flowVersion.notes,
        },
      });
    },
    onSuccess: (data) => {
      openNewWindow(`/flows/${data.id}`);
    },
  });

  const { mutate: exportFlow, isPending: isExportPending } =
    flowHooks.useExportFlows();

  const showRename = !readonly;
  const showDuplicate = !embedState.hideDuplicateFlow;
  const showMove = !embedState.hideFolders;
  const showExport = !embedState.hideExportAndImportFlow;
  const showImport = !readonly && !embedState.hideExportAndImportFlow;
  const showShare = !embedState.isEmbedded;
  const showChangeOwner =
    !readonly && hasProjectMembers && !embedState.isEmbedded;
  const showDelete =
    !readonly &&
    (!embedState.isEmbedded || !embedState.disableNavigationInBuilder);

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="min-w-56"
          noAnimationOnOut={true}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <ChatMenuItem />
          {showRename && (
            <PermissionNeededTooltip
              hasPermission={userHasPermissionToUpdateFlow}
            >
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  onRename();
                }}
                disabled={!userHasPermissionToUpdateFlow}
              >
                <Pencil className="size-4" />
                <span>{t('Rename')}</span>
              </DropdownMenuItem>
            </PermissionNeededTooltip>
          )}
          {onConnectionsClick && (
            <DropdownMenuItem
              onSelect={() => {
                setOpen(false);
                onConnectionsClick();
              }}
            >
              <Plug className="size-4" />
              <span>{t('Connections in this flow')}</span>
            </DropdownMenuItem>
          )}
          {showDuplicate && (
            <PermissionNeededTooltip
              hasPermission={userHasPermissionToUpdateFlow}
            >
              <DropdownMenuItem
                disabled={!userHasPermissionToUpdateFlow}
                onSelect={(e) => {
                  e.preventDefault();
                  duplicateFlow();
                }}
              >
                {isDuplicatePending ? (
                  <LoadingSpinner className="size-4" />
                ) : (
                  <Copy className="size-4" />
                )}
                <span>
                  {isDuplicatePending ? t('Duplicating') : t('Duplicate')}
                </span>
              </DropdownMenuItem>
            </PermissionNeededTooltip>
          )}
          {showMove && (
            <PermissionNeededTooltip
              hasPermission={
                userHasPermissionToUpdateFlow && userHasPermissionToWriteFolder
              }
            >
              <DropdownMenuItem
                disabled={
                  !userHasPermissionToUpdateFlow ||
                  !userHasPermissionToWriteFolder
                }
                onSelect={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  setIsMoveOpen(true);
                }}
              >
                <CornerUpLeft className="size-4" />
                <span>{t('Move to')}</span>
              </DropdownMenuItem>
            </PermissionNeededTooltip>
          )}
          {showExport && (
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                exportFlow([flow]);
              }}
            >
              {isExportPending ? (
                <LoadingSpinner className="size-4" />
              ) : (
                <Download className="size-4" />
              )}
              <span>{isExportPending ? t('Exporting') : t('Export')}</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator />

          {showImport && (
            <PermissionNeededTooltip
              hasPermission={userHasPermissionToUpdateFlow}
            >
              <ImportFlowDialog
                insideBuilder={true}
                flowId={flow.id}
                savePendingEdits={savePendingEdits}
              >
                <DropdownMenuItem
                  disabled={!userHasPermissionToUpdateFlow}
                  onSelect={(e) => e.preventDefault()}
                >
                  <Import className="size-4" />
                  <span>{t('Import')}</span>
                </DropdownMenuItem>
              </ImportFlowDialog>
            </PermissionNeededTooltip>
          )}
          {showShare && (
            <ShareTemplateDialog
              flowId={flow.id}
              flowVersionId={flowVersion.id}
            >
              <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                <Share2 className="size-4" />
                <span>{t('Share as template')}</span>
              </DropdownMenuItem>
            </ShareTemplateDialog>
          )}
          {showChangeOwner && (
            <PermissionNeededTooltip
              hasPermission={userHasPermissionToUpdateFlow}
            >
              <ChangeOwnerDialog flow={flow} onOwnerChange={() => undefined}>
                <DropdownMenuItem
                  disabled={!userHasPermissionToUpdateFlow}
                  onSelect={(e) => e.preventDefault()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <User className="size-4" />
                  <span>{t('Change owner')}</span>
                </DropdownMenuItem>
              </ChangeOwnerDialog>
            </PermissionNeededTooltip>
          )}
          <PermissionNeededTooltip hasPermission={userHasPermissionToPushToGit}>
            <PublishedNeededTooltip allowPush={allowPush}>
              <PushToGitDialog type="flow" flows={[flow]}>
                <DropdownMenuItem
                  disabled={!userHasPermissionToPushToGit || !allowPush}
                  onSelect={(e) => e.preventDefault()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <UploadCloud className="size-4" />
                  <span>{t('Push to Git')}</span>
                </DropdownMenuItem>
              </PushToGitDialog>
            </PublishedNeededTooltip>
          </PermissionNeededTooltip>
          {showSupport && (
            <DropdownMenuItem onSelect={() => openNewWindow(supportUrl)}>
              <CircleHelp className="size-4" />
              <span>{t('Support')}</span>
            </DropdownMenuItem>
          )}

          {(onDiscardChangesClick || showDelete) && <DropdownMenuSeparator />}

          {onDiscardChangesClick && (
            <DropdownMenuItem
              onSelect={() => {
                setOpen(false);
                onDiscardChangesClick();
              }}
            >
              <Undo2 className="size-4" />
              <span>{t('Discard changes')}</span>
            </DropdownMenuItem>
          )}
          {showDelete && (
            <PermissionNeededTooltip
              hasPermission={userHasPermissionToUpdateFlow}
            >
                <DropdownMenuItem
                  disabled={!userHasPermissionToUpdateFlow}
                  className="text-danger-11 focus:text-danger-11"
                  onClick={(e) => e.stopPropagation()}
                  onSelect={() => {
                    setOpen(false);
                    setIsDeleteOpen(true);
                  }}
                >
                  <Trash2 className="size-4 text-danger-11" />
                  <span>{t('Delete')}</span>
                </DropdownMenuItem>
            </PermissionNeededTooltip>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmationDeleteDialog
                title={t('Delete flow?')}
                itemName={flowVersion.displayName || t('Untitled')}
                message={
                  <>
                    {t('Its versions and run history will be deleted too.')}
                    {isDevelopmentBranch && (
                      <span className="mt-2 block font-semibold">
                        {t(
                          'You are on a development branch, so the flow will also be deleted from the remote repository.',
                        )}
                      </span>
                    )}
                  </>
                }
                mutationFn={async () => {
                  await flowsApi.delete(flow.id);
                  onDelete();
                }}
                entityName={t('flow')}
                buttonText={t('Delete')}
                pendingText={t('Deleting…')}
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
      />
      <MoveToFolderDialog
        open={isMoveOpen}
        onOpenChange={setIsMoveOpen}
        folders={folders}
        selectedFolderId={folderToMoveId}
        onFolderChange={setFolderToMoveId}
        onConfirm={() => moveFlow()}
        isMoving={isMovePending}
      />
    </>
  );
};

export default FlowActionMenu;

type FlowActionMenuProps = {
  flow: PopulatedFlow;
  flowVersion: FlowVersion;
  children?: React.ReactNode;
  readonly: boolean;
  onRename: () => void;
  onMoveTo: (folderId: string) => void;
  onDelete: () => void;
  onConnectionsClick?: () => void;
  onDiscardChangesClick?: () => void;
  savePendingEdits: () => Promise<void>;
};
