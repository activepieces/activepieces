import { ErrorCode, Permission } from '@activepieces/core-utils';
import {
  InvitationType,
  PlatformRole,
  ProjectMemberWithUser,
  UserInvitation,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { UserAvatar } from '@/components/custom/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  Tooltip,
  TooltipContent,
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
import { useMemberListCache } from './use-member-rows';

export const MemberRow = ({
  row,
  refetch,
}: {
  row: MemberRowData;
  refetch: () => void;
}) => {
  return (
    <div
      role="row"
      className="flex h-15 items-center gap-3 border-b border-gray-5"
      data-testid="project-member-row"
    >
      <PersonCell row={row} />
      <div role="cell" className="w-42 shrink-0">
        <RoleCell row={row} />
      </div>
      <div
        role="cell"
        className="flex size-8 shrink-0 items-center justify-center"
      >
        <ActionsCell row={row} refetch={refetch} />
      </div>
    </div>
  );
};

export const MembersListHeader = () => (
  <div
    role="row"
    className="sticky top-12 z-10 flex h-9 shrink-0 items-center gap-3 border-b border-gray-6 bg-panel text-[13px] text-gray-11"
  >
    <div role="columnheader" className="flex-1 pl-11">
      {t('Name')}
    </div>
    <div role="columnheader" className="w-42 shrink-0 pl-3">
      {t('Role')}
    </div>
    <div role="columnheader" className="w-8 shrink-0" />
  </div>
);

const PersonCell = ({ row }: { row: MemberRowData }) => {
  const currentUserId = userHooks.useCurrentUser().data?.id;
  const person = personOf(row);
  return (
    <div role="cell" className="flex min-w-0 flex-1 items-center gap-3">
      {row.type === 'invitation' ? (
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-5 text-[13px] font-semibold text-gray-11">
          {person.email.charAt(0).toUpperCase()}
        </div>
      ) : (
        <UserAvatar
          name={person.name}
          email={person.email}
          size={32}
          disableTooltip={true}
          imageUrl={
            row.type === 'platform-admin-operator' ? row.data.imageUrl : null
          }
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          <TextWithTooltip tooltipMessage={person.name}>
            <p className="truncate text-sm font-medium leading-5">
              {person.name}
              {person.userId === currentUserId && (
                <span className="font-normal text-gray-11"> {t('(you)')}</span>
              )}
            </p>
          </TextWithTooltip>
          {row.type === 'invitation' &&
            row.data.type === InvitationType.PLATFORM && (
              <PlatformInviteBadge />
            )}
        </div>
        <TextWithTooltip tooltipMessage={person.subtitle}>
          <p className="truncate text-[13px] leading-[18px] text-gray-11">
            {person.subtitle}
          </p>
        </TextWithTooltip>
      </div>
    </div>
  );
};

const RoleCell = ({ row }: { row: MemberRowData }) => {
  const { data: rolesData, isPending: rolesLoading } =
    projectRoleQueries.useProjectRoles(true);
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const cache = useMemberListCache();
  const { mutate, isPending: isAssigningRole } =
    projectMembersMutations.useUpdateMemberRole({
      onSuccess: (variables) => {
        if (row.type === 'member') {
          const { user } = row.data;
          toast.success(
            t('{firstName} {lastName} role has become {roleName}', {
              firstName: user.firstName,
              lastName: user.lastName,
              roleName: variables.role,
            }),
          );
          const role = rolesData?.data.find(
            (projectRole) => projectRole.name === variables.role,
          );
          if (role) {
            cache.setRole({ memberId: row.data.id, role });
          }
        }
      },
      onError: (error) => {
        internalErrorToast({ error });
      },
    });

  if (row.type === 'platform-admin-operator') {
    return (
      <span className="pl-3 text-sm text-gray-11">
        {formatUtils.convertEnumToHumanReadable(row.data.platformRole)}
      </span>
    );
  }
  if (row.type === 'invitation') {
    return (
      <span className="pl-3 text-sm">{row.data.projectRole?.name ?? ''}</span>
    );
  }

  const roleName = row.data.projectRole.name;
  const canUpdateRole = checkAccess(Permission.WRITE_PROJECT_MEMBER);
  if (project.ownerId === row.data.userId || !canUpdateRole) {
    return <span className="pl-3 text-sm">{roleName}</span>;
  }

  return (
    <RoleSelector
      type="project"
      value={roleName}
      onValueChange={(role) => mutate({ memberId: row.data.id, role })}
      roles={rolesData?.data ?? []}
      isLoading={rolesLoading}
      isAssigningRole={isAssigningRole}
    />
  );
};

const ActionsCell = ({
  row,
  refetch,
}: {
  row: MemberRowData;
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
  const cache = useMemberListCache();

  if (row.type === 'platform-admin-operator') {
    return null;
  }

  const isLastProject = row.type === 'member' && row.data.isLastProject;
  const userHasPermissionToDelete =
    row.type === 'member'
      ? checkAccess(Permission.WRITE_PROJECT_MEMBER)
      : checkAccess(Permission.WRITE_INVITATION);
  const isOwner = row.type === 'member' && project.ownerId === row.data.userId;
  const isPlatformInvitation =
    row.type === 'invitation' && row.data.type === InvitationType.PLATFORM;
  const invitesPlatformMember =
    isPlatformInvitation && row.data.platformRole === PlatformRole.MEMBER;
  const stillJoinsAsDefaultProject =
    invitesPlatformMember && activeDefaultProjectIds.includes(project.id);
  const revokesInvite =
    invitesPlatformMember &&
    !personalProjectsActive &&
    activeDefaultProjectIds.length === 0;

  if (
    isOwner ||
    !userHasPermissionToDelete ||
    (isPlatformInvitation && !isPlatformAdmin)
  ) {
    return null;
  }

  const deleteMember = async () => {
    if (row.type === 'member') {
      await projectMembersApi.delete(row.data.id);
    } else if (isPlatformInvitation) {
      await userInvitationApi.removeProject({
        id: row.data.id,
        projectId: project.id,
      });
    } else {
      await userInvitationApi.delete(row.data.id);
    }
    cache.remove(row);
  };

  const displayName = personOf(row).name;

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
            ? t('Remove from this project?')
            : row.type === 'invitation'
            ? t('Remove Invitation')
            : t('Remove Member')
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
            : row.type === 'invitation'
            ? t('This invitation will be revoked immediately.')
            : t('This member will lose access to the project immediately.')
        }
        mutationFn={() => deleteMember()}
        entityName={displayName}
        buttonText={revokesInvite ? t('Revoke invite') : undefined}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('Remove')}
          data-testid="project-member-remove"
        >
          <Trash2 className="size-4 text-gray-11" />
        </Button>
      </ConfirmationDeleteDialog>
      <LastProjectDialog
        open={isLastProjectOpen}
        onOpenChange={setIsLastProjectOpen}
        memberName={displayName}
      />
    </>
  );
};

const PlatformInviteBadge = () => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Badge variant="outline" className="shrink-0 text-gray-11">
        {t('Platform invite')}
      </Badge>
    </TooltipTrigger>
    <TooltipContent>
      {t('Invited to the platform with this project.')}
    </TooltipContent>
  </Tooltip>
);

function personOf(row: MemberRowData) {
  switch (row.type) {
    case 'member':
      return {
        name: `${row.data.user.firstName} ${row.data.user.lastName}`,
        email: row.data.user.email,
        subtitle: row.data.user.email,
        userId: row.data.userId,
      };
    case 'platform-admin-operator':
      return {
        name: `${row.data.firstName} ${row.data.lastName}`,
        email: row.data.email,
        subtitle: row.data.email,
        userId: row.data.id,
      };
    case 'invitation':
      return {
        name: row.data.email,
        email: row.data.email,
        subtitle: t('Pending invitation'),
        userId: null,
      };
  }
}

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
