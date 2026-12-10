import {
  PlatformRole,
  UserStatus,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  CircleMinus,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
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
import { AdminControl, adminControl } from '@/lib/admin-control';
import { authenticationSession } from '@/lib/authentication-session';

import { UserRowData } from '../index';

import { UpdateUserDialog } from './update-user-dialog';

type UserActionsProps = {
  row: UserRowData;
  isUpdatingStatus: boolean;
  onDelete: (row: UserRowData) => Promise<void>;
  onToggleStatus: (user: UserWithMetaInformation) => void;
  onUpdate: () => void;
};

export const UserActions = ({
  row,
  isUpdatingStatus,
  onDelete,
  onToggleStatus,
  onUpdate,
}: UserActionsProps) => {
  const [open, setOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const isInvitation = row.type === 'invitation';
  const isAdmin = !isInvitation && row.data.platformRole === PlatformRole.ADMIN;
  const isActive = !isInvitation && row.data.status === UserStatus.ACTIVE;
  const isSelf =
    !isInvitation && row.data.id === authenticationSession.getCurrentUserId();

  return (
    <div className="flex justify-end">
      <DropdownMenu modal={true} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-gray-11"
            aria-label={t('More actions')}
            data-testid="platform-user-actions"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!isInvitation && (
            <UpdateUserDialog
              userId={row.data.id}
              email={row.data.email}
              firstName={row.data.firstName}
              role={row.data.platformRole}
              externalId={row.data.externalId ?? undefined}
              hasProjects={row.data.hasProjects ?? true}
              onUpdate={onUpdate}
            >
              <DropdownMenuItem
                onSelect={(e) => e.preventDefault()}
                {...adminControl(AdminControl.USERS_EDIT_OPEN)}
              >
                <Pencil className="h-4 w-4" />
                {t('Edit')}
              </DropdownMenuItem>
            </UpdateUserDialog>
          )}
          {!isInvitation && (
            <OwnAccountHint show={isSelf}>
              <DropdownMenuItem
                disabled={isAdmin || isUpdatingStatus || isSelf}
                onSelect={() => {
                  onToggleStatus(row.data);
                  setOpen(false);
                }}
                {...adminControl(
                  isActive
                    ? AdminControl.USERS_DEACTIVATE_RUN
                    : AdminControl.USERS_ACTIVATE_RUN,
                )}
              >
                {isActive ? (
                  <CircleMinus className="h-4 w-4" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                {isActive ? t('Deactivate') : t('Activate')}
              </DropdownMenuItem>
            </OwnAccountHint>
          )}
          <DropdownMenuSeparator />
          <OwnAccountHint show={isSelf}>
            <DropdownMenuItem
              variant="destructive"
              disabled={isSelf}
              onSelect={() => {
                setOpen(false);
                setDeleteOpen(true);
              }}
              {...adminControl(AdminControl.USERS_DELETE_OPEN)}
            >
              <Trash className="h-4 w-4" />
              {t('Delete')}
            </DropdownMenuItem>
          </OwnAccountHint>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmationDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        buttonText={t('Delete')}
        pendingText={t('Deleting…')}
        errorTitle={
          isInvitation
            ? t("Couldn't delete invitation")
            : t("Couldn't delete member")
        }
        title={isInvitation ? t('Delete invitation?') : t('Delete member?')}
        itemName={row.data.email}
        message={
          isInvitation
            ? t('The invite link will stop working.')
            : t(
                'They lose access to every project, and all their data is deleted.',
              )
        }
        entityName={`${isInvitation ? t('Invitation') : t('Member')} ${
          row.data.email
        }`}
        mutationFn={() => onDelete(row)}
        controlId={AdminControl.USERS_DELETE_CONFIRM}
      />
    </div>
  );
};

const OwnAccountHint = ({
  show,
  children,
}: {
  show: boolean;
  children: ReactNode;
}) => {
  if (!show) {
    return children;
  }
  return (
    <Tooltip delayDuration={100}>
      <TooltipTrigger asChild>
        <div>{children}</div>
      </TooltipTrigger>
      <TooltipContent side="left">
        {t("You can't deactivate or delete your own account")}
      </TooltipContent>
    </Tooltip>
  );
};
