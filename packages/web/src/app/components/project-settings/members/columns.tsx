import { ErrorCode, Permission } from '@activepieces/core-utils';
import {
  InvitationType,
  PlatformRole,
  ProjectMemberWithUser,
  UserInvitation,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Info, Trash2, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { RowMenuItem, RowMenuTrigger } from '@/app/routes/connections/row-menu';
import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { UserAvatar } from '@/components/custom/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  projectMembersApi,
  userInvitationApi,
  RoleSelector,
  projectMembersMutations,
} from '@/features/members';
import { projectRoleQueries } from '@/features/platform-admin';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';

import { LastProjectDialog } from './last-project-dialog';

export type MemberRowData =
  | {
      id: string;
      type: 'member';
      data: ProjectMemberWithUser;
    }
  | {
      id: string;
      type: 'invitation';
      data: UserInvitation;
    }
  | {
      id: string;
      type: 'platform-admin-operator';
      data: UserWithMetaInformation;
    };

type MembersTableColumnsProps = {
  refetch: () => void;
};

const RoleCell = ({
  row,
  refetch,
}: {
  row: { original: MemberRowData };
  refetch: () => void;
}) => {
  const { data: rolesData, isPending: rolesLoading } =
    projectRoleQueries.useProjectRoles(true);

  const roles = rolesData?.data ?? [];
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const userHasPermissionToUpdateRole =
    checkAccess(Permission.WRITE_PROJECT_MEMBER) &&
    row.original.type === 'member';

  const isOwner =
    row.original.type === 'member' &&
    project.ownerId === row.original.data.userId;

  const isPlatformAdminOrOperator =
    row.original.type === 'platform-admin-operator';

  const { mutate, isPending: isAssigningRole } =
    projectMembersMutations.useUpdateMemberRole({
      onSuccess: (variables) => {
        if (row.original.type === 'member') {
          const { user } = row.original.data;
          toast.success(
            t('{firstName} {lastName} role has become {roleName}', {
              firstName: user.firstName,
              lastName: user.lastName,
              roleName: variables.role,
            }),
          );
        }
        refetch();
      },
      onError: (error) => {
        internalErrorToast({ error });
      },
    });

  const handleValueChange = (value: string) => {
    if (row.original.type === 'member') {
      mutate({ memberId: row.original.data.id, role: value });
    }
  };

  const roleName =
    row.original.type === 'member'
      ? row.original.data.projectRole.name
      : row.original.type === 'platform-admin-operator'
      ? formatUtils.convertEnumToHumanReadable(row.original.data.platformRole)
      : row.original.data.projectRole?.name ?? '';

  if (isOwner || isPlatformAdminOrOperator) {
    return <span className="text-sm">{roleName}</span>;
  }

  if (row.original.type === 'invitation') {
    return (
      <div className="relative">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="h-4 w-4 text-warning-11 absolute left-0 top-1/2 -translate-y-1/2 -translate-x-6" />
            </TooltipTrigger>
            <TooltipContent>
              <p>{t('Invitation pending')}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <Button
          variant="outline"
          className="w-[150px] justify-between cursor-not-allowed"
          disabled={true}
        >
          <span>{roleName}</span>
          <ChevronDown className="ml-2 h-4 w-4 opacity-50" />
        </Button>
      </div>
    );
  }

  return (
    <PermissionNeededTooltip hasPermission={userHasPermissionToUpdateRole}>
      <div className="w-[150px]">
        <RoleSelector
          type="project"
          value={roleName}
          onValueChange={handleValueChange}
          disabled={!userHasPermissionToUpdateRole}
          roles={roles}
          isLoading={rolesLoading}
          isAssigningRole={isAssigningRole}
          ariaLabel={t('Role')}
        />
      </div>
    </PermissionNeededTooltip>
  );
};

const ActionsCell = ({
  row,
  refetch,
}: {
  row: { original: MemberRowData };
  refetch: () => void;
}) => {
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { activeDefaultProjectIds, personalProjectsActive } =
    platformHooks.useNewMemberSettings();
  const { data: currentUser } = userHooks.useCurrentUser();
  const isPlatformAdmin = currentUser?.platformRole === PlatformRole.ADMIN;
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isLastProjectOpen, setIsLastProjectOpen] = useState(false);
  const isLastProject =
    row.original.type === 'member' && row.original.data.isLastProject === true;

  const userHasPermissionToDelete =
    row.original.type === 'member'
      ? checkAccess(Permission.WRITE_PROJECT_MEMBER)
      : checkAccess(Permission.WRITE_INVITATION);

  const isOwner =
    row.original.type === 'member' &&
    project.ownerId === row.original.data.userId;

  const isPlatformAdminOrOperator =
    row.original.type === 'platform-admin-operator';

  const isPlatformInvitation =
    row.original.type === 'invitation' &&
    row.original.data.type === InvitationType.PLATFORM;

  const stillJoinsAsDefaultProject =
    row.original.type === 'invitation' &&
    row.original.data.type === InvitationType.PLATFORM &&
    row.original.data.platformRole === PlatformRole.MEMBER &&
    activeDefaultProjectIds.includes(project.id);

  const revokesInvite =
    row.original.type === 'invitation' &&
    row.original.data.type === InvitationType.PLATFORM &&
    row.original.data.platformRole === PlatformRole.MEMBER &&
    !personalProjectsActive &&
    activeDefaultProjectIds.length === 0;

  const deleteMember = async () => {
    if (row.original.type === 'member') {
      await projectMembersApi.delete(row.original.data.id);
    } else if (isPlatformInvitation) {
      await userInvitationApi.removeProject({
        id: row.original.data.id,
        projectId: project.id,
      });
    } else {
      await userInvitationApi.delete(row.original.data.id);
    }
    refetch();
  };

  if (
    isOwner ||
    isPlatformAdminOrOperator ||
    (isPlatformInvitation && !isPlatformAdmin)
  ) {
    return null;
  }

  const displayName =
    row.original.type === 'member'
      ? `${row.original.data.user.firstName} ${row.original.data.user.lastName}`
      : row.original.data.email;
  const actionLabel = revokesInvite
    ? t('Revoke invitation')
    : isPlatformInvitation
    ? t('Remove from project')
    : row.original.type === 'invitation'
    ? t('Revoke invitation')
    : t('Remove member');

  return (
    <>
      <ConfirmationDeleteDialog
        open={isConfirmOpen}
        onOpenChange={(open) => {
          if (open && isLastProject) {
            setIsLastProjectOpen(true);
            return;
          }
          setIsConfirmOpen(open);
        }}
        onError={(error) => {
          setIsConfirmOpen(false);
          if (api.isApError(error, ErrorCode.LAST_PROJECT)) {
            setIsLastProjectOpen(true);
            refetch();
            return;
          }
          internalErrorToast({ error });
        }}
        title={
          isPlatformInvitation
            ? t('Remove {name} from this project?', { name: displayName })
            : row.original.type === 'invitation'
            ? t('Revoke invitation for {email}?', { email: displayName })
            : t('Remove {name} from this project?', { name: displayName })
        }
        message={
          stillJoinsAsDefaultProject
            ? t('removePlatformInviteFromDefaultProject', {
                email: displayName,
                projectName: project.displayName,
              })
            : revokesInvite
            ? t('removePlatformInviteRevokesIt', {
                email: displayName,
              })
            : isPlatformInvitation
            ? t('removePlatformInviteFromProject', {
                email: displayName,
                projectName: project.displayName,
              })
            : row.original.type === 'invitation'
            ? t('This invitation will be revoked immediately.')
            : t('This member will lose access to the project immediately.')
        }
        mutationFn={() => deleteMember()}
        entityName={displayName}
        buttonText={actionLabel}
      />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <RowMenuTrigger
            aria-label={t('Actions for {name}', { name: displayName })}
            data-testid="project-member-actions"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <RowMenuItem
            icon={Trash2}
            destructive
            disabledReason={
              userHasPermissionToDelete ? undefined : t('Permission needed')
            }
            onSelect={() => {
              if (isLastProject) {
                setIsLastProjectOpen(true);
                return;
              }
              setIsConfirmOpen(true);
            }}
          >
            <span data-testid="project-member-remove">{actionLabel}</span>
          </RowMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LastProjectDialog
        open={isLastProjectOpen}
        onOpenChange={setIsLastProjectOpen}
        memberName={displayName}
      />
    </>
  );
};

const PlatformInviteBadge = () => (
  <TooltipProvider>
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="w-fit text-gray-11">
          {t('Platform invite')}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        {t('Invited to the platform with this project.')}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
);

export const membersTableColumns = ({
  refetch,
}: MembersTableColumnsProps): (ColumnDef<RowDataWithActions<MemberRowData>> & {
  accessorKey: string;
})[] => [
  {
    accessorKey: 'member',
    size: 250,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('Member')} />
    ),
    cell: ({ row }) => {
      if (row.original.type === 'invitation') {
        const email = row.original.data.email;
        return (
          <div className="flex items-center space-x-4 min-w-0">
            <UserAvatar
              name={email}
              email={email}
              size={32}
              disableTooltip={true}
            />
            <div className="flex flex-col gap-1 min-w-0">
              <TextWithTooltip tooltipMessage={email}>
                <p className="text-sm text-warning-11">{email}</p>
              </TextWithTooltip>
              {row.original.data.type === InvitationType.PLATFORM && (
                <PlatformInviteBadge />
              )}
            </div>
          </div>
        );
      }

      if (row.original.type === 'platform-admin-operator') {
        const email = row.original.data.email;
        const name = `${row.original.data.firstName} ${row.original.data.lastName}`;

        return (
          <div className="flex items-center space-x-4 min-w-0">
            <UserAvatar
              name={name}
              email={email}
              size={32}
              disableTooltip={true}
              imageUrl={row.original.data.imageUrl}
            />
            <div className="flex flex-col gap-1 min-w-0">
              <p className="text-sm font-medium leading-none">{name}</p>
              <TextWithTooltip tooltipMessage={email}>
                <p className="text-sm text-gray-11">{email}</p>
              </TextWithTooltip>
            </div>
          </div>
        );
      }

      const email = row.original.data.user.email;
      const name = `${row.original.data.user.firstName} ${row.original.data.user.lastName}`;

      return (
        <div className="flex items-center space-x-4 min-w-0">
          <UserAvatar
            name={name}
            email={email}
            size={32}
            disableTooltip={true}
          />
          <div className="flex flex-col gap-1 min-w-0">
            <p className="text-sm font-medium leading-none">{name}</p>
            <TextWithTooltip tooltipMessage={email}>
              <p className="text-sm text-gray-11">{email}</p>
            </TextWithTooltip>
          </div>
        </div>
      );
    },
  },
  {
    accessorKey: 'role',
    size: 180,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('Role')} />
    ),
    cell: ({ row }) => {
      return (
        <div onClick={(e) => e.stopPropagation()}>
          <RoleCell row={row} refetch={refetch} />
        </div>
      );
    },
  },
  {
    accessorKey: 'actions',
    header: ({ column }) => <DataTableColumnHeader column={column} title="" />,
    cell: ({ row }) => {
      return (
        <div
          className="flex justify-end"
          onClick={(e) => e.stopPropagation()}
        >
          <ActionsCell row={row} refetch={refetch} />
        </div>
      );
    },
  },
];
