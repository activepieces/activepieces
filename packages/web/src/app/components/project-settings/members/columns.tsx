import { ErrorCode, Permission } from '@activepieces/core-utils';
import {
  InvitationType,
  PlatformRole,
  ProjectMemberWithUser,
  UserInvitation,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Check, ChevronDown, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { LoadingSpinner } from '@/components/custom/spinner';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { UserAvatar } from '@/components/custom/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@/components/ui/drawer';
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
import { roleCopy } from '@/features/members/lib/role-copy';
import { projectRoleQueries } from '@/features/platform-admin';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { LastProjectDialog } from './last-project-dialog';
import { useMemberListCache } from './use-member-rows';

export const MemberRow = ({
  row,
  refetch,
  isMobile,
}: {
  row: MemberRowData;
  refetch: () => void;
  isMobile: boolean;
}) => {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const roleChange = useRoleChange(row);
  const canRemove = useCanRemove(row);
  const opensSheet = isMobile && roleChange.canChange;
  return (
    <div
      role="row"
      className="flex h-15 items-center gap-3 border-b border-gray-5"
      data-testid="project-member-row"
    >
      <PersonCell row={row} />
      {opensSheet ? (
        <div role="cell" className="shrink-0">
          <Button
            variant="ghost"
            className="h-11 gap-1 px-2 text-sm"
            onClick={() => setIsSheetOpen(true)}
          >
            {roleNameOf(row)}
            <ChevronDown className="size-4 text-gray-11" />
          </Button>
        </div>
      ) : (
        <div role="cell" className="shrink-0 md:w-42">
          <RoleCell row={row} roleChange={roleChange} />
        </div>
      )}
      {(!isMobile || (!opensSheet && canRemove)) && (
        <div
          role="cell"
          className="flex size-8 shrink-0 items-center justify-center max-md:size-11"
        >
          {canRemove && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="max-md:size-11"
              aria-label={t('Remove')}
              data-testid="project-member-remove"
              onClick={() => setIsConfirmOpen(true)}
            >
              <Trash2 className="size-4 text-gray-11" />
            </Button>
          )}
        </div>
      )}
      {isConfirmOpen && row.type !== 'platform-admin-operator' && (
        <RemoveDialog
          row={row}
          refetch={refetch}
          onClose={() => setIsConfirmOpen(false)}
        />
      )}
      {isSheetOpen && (
        <MemberSheet
          row={row}
          roleChange={roleChange}
          canRemove={canRemove}
          onClose={() => setIsSheetOpen(false)}
          onRemove={() => {
            setIsSheetOpen(false);
            setIsConfirmOpen(true);
          }}
        />
      )}
    </div>
  );
};

const MemberSheet = ({
  row,
  roleChange,
  canRemove,
  onClose,
  onRemove,
}: {
  row: MemberRowData;
  roleChange: ReturnType<typeof useRoleChange>;
  canRemove: boolean;
  onClose: () => void;
  onRemove: () => void;
}) => (
  <Drawer open onOpenChange={(open) => !open && onClose()}>
    <DrawerContent>
      <div className="flex flex-col gap-0.5 px-5 pt-2 pb-3">
        <DrawerTitle className="truncate">{personOf(row).name}</DrawerTitle>
        <DrawerDescription>{personOf(row).email}</DrawerDescription>
      </div>
      <div className="flex min-h-0 flex-col overflow-y-auto px-2 pb-[max(16px,env(safe-area-inset-bottom))]">
        {roleChange.canChange && roleChange.rolesLoading && (
          <div className="flex h-12 items-center justify-center">
            <LoadingSpinner className="size-5" />
          </div>
        )}
        {roleChange.canChange &&
          roleChange.roles.map((role) => (
            <Button
              key={role.id}
              variant="ghost"
              className="h-auto min-h-15 shrink-0 justify-between gap-3 px-3 py-2 text-left font-normal whitespace-normal has-[>svg]:px-3"
              disabled={roleChange.isPending}
              onClick={() => {
                if (role.name !== roleNameOf(row)) {
                  roleChange.change(role.name);
                }
                onClose();
              }}
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-base leading-6">{role.name}</span>
                <span className="text-[13px] leading-[18px] text-gray-11">
                  {roleCopy.projectRoleSummary({
                    name: role.name,
                    permissions: role.permissions,
                  })}
                </span>
              </span>
              {role.name === roleNameOf(row) && <Check className="size-4" />}
            </Button>
          ))}
        {canRemove && (
          <Button
            variant="ghost"
            className="h-12 shrink-0 justify-start gap-3 px-3 text-base font-normal has-[>svg]:px-3"
            onClick={onRemove}
          >
            <Trash2 className="size-4 text-gray-11" />
            {row.type === 'invitation'
              ? t('Revoke invitation')
              : t('Remove from project')}
          </Button>
        )}
      </div>
    </DrawerContent>
  </Drawer>
);

export const MembersListHeader = () => (
  <div
    role="row"
    className="sticky top-12 z-10 flex h-9 shrink-0 items-center gap-3 border-b border-gray-6 bg-panel text-[13px] text-gray-11 max-md:hidden"
  >
    <div role="columnheader" className="flex-1 pl-11">
      {t('Name')}
    </div>
    <div role="columnheader" className="w-42 shrink-0 pl-3">
      {t('Role')}
    </div>
    <div role="columnheader" className="w-8 shrink-0">
      <span className="sr-only">{t('Actions')}</span>
    </div>
  </div>
);

const PersonCell = ({ row }: { row: MemberRowData }) => {
  const currentUserId = userHooks.useCurrentUser().data?.id;
  const person = personOf(row);
  return (
    <div role="cell" className="flex min-w-0 flex-1 items-center gap-3">
      <UserAvatar
        name={person.name}
        email={person.email}
        size={32}
        disableTooltip={true}
        imageUrl={
          row.type === 'platform-admin-operator' ? row.data.imageUrl : null
        }
      />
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

function useRoleChange(row: MemberRowData) {
  const { data: rolesData, isPending: rolesLoading } =
    projectRoleQueries.useProjectRoles(true);
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const cache = useMemberListCache();
  const { mutate, isPending } = projectMembersMutations.useUpdateMemberRole({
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
        cache.setRole({ memberId: row.data.id, role });
      }
    },
    onError: (error) => {
      internalErrorToast({ error });
    },
  });
  return {
    roles: rolesData?.data ?? [],
    rolesLoading,
    isPending,
    canChange:
      row.type === 'member' &&
      project.ownerId !== row.data.userId &&
      checkAccess(Permission.WRITE_PROJECT_MEMBER),
    change: (role: string) => {
      if (row.type === 'member') {
        mutate({ memberId: row.data.id, role });
      }
    },
  };
}

const RoleCell = ({
  row,
  roleChange,
}: {
  row: MemberRowData;
  roleChange: ReturnType<typeof useRoleChange>;
}) => {
  if (!roleChange.canChange) {
    return (
      <span
        className={cn('pl-3 text-sm', {
          'text-gray-11': row.type === 'platform-admin-operator',
        })}
      >
        {roleNameOf(row)}
      </span>
    );
  }
  return (
    <RoleSelector
      type="project"
      value={roleNameOf(row)}
      onValueChange={roleChange.change}
      roles={roleChange.roles}
      isLoading={roleChange.rolesLoading}
      isAssigningRole={roleChange.isPending}
    />
  );
};

function roleNameOf(row: MemberRowData): string {
  switch (row.type) {
    case 'member':
      return row.data.projectRole.name;
    case 'invitation':
      return (
        row.data.projectRole?.name ??
        formatUtils.convertEnumToHumanReadable(row.data.platformRole ?? '')
      );
    case 'platform-admin-operator':
      return formatUtils.convertEnumToHumanReadable(row.data.platformRole);
  }
}

function useCanRemove(row: MemberRowData): boolean {
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { data: currentUser } = userHooks.useCurrentUser();
  if (row.type === 'platform-admin-operator') {
    return false;
  }
  if (row.type === 'invitation') {
    return (
      checkAccess(Permission.WRITE_INVITATION) &&
      (row.data.type !== InvitationType.PLATFORM ||
        currentUser?.platformRole === PlatformRole.ADMIN)
    );
  }
  return (
    checkAccess(Permission.WRITE_PROJECT_MEMBER) &&
    project.ownerId !== row.data.userId
  );
}

const RemoveDialog = ({
  row,
  refetch,
  onClose,
}: {
  row: Exclude<MemberRowData, { type: 'platform-admin-operator' }>;
  refetch: () => void;
  onClose: () => void;
}) => {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { activeDefaultProjectIds, personalProjectsActive } =
    platformHooks.useNewMemberSettings();
  const cache = useMemberListCache();
  const [isLastProjectOpen, setIsLastProjectOpen] = useState(
    row.type === 'member' && row.data.isLastProject === true,
  );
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
        open={!isLastProjectOpen}
        onOpenChange={(open) => !open && onClose()}
        onError={(error) => {
          if (api.isApError(error, ErrorCode.LAST_PROJECT)) {
            setIsLastProjectOpen(true);
            refetch();
            return;
          }
          onClose();
          internalErrorToast({ error });
        }}
        title={
          isPlatformInvitation
            ? t('Remove from this project?')
            : row.type === 'invitation'
            ? t('Remove Invitation')
            : t('Remove {name}?', { name: displayName })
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
            : t('They lose access to {project} right away.', {
                project: project.displayName,
              })
        }
        mutationFn={() => deleteMember()}
        entityName={displayName}
        buttonText={revokesInvite ? t('Revoke invite') : undefined}
      />
      <LastProjectDialog
        open={isLastProjectOpen}
        onOpenChange={(open) => !open && onClose()}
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
        name: nameOrEmail(row.data.user),
        email: row.data.user.email,
        subtitle: row.data.user.email,
        userId: row.data.userId,
      };
    case 'platform-admin-operator':
      return {
        name: nameOrEmail(row.data),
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

function nameOrEmail({
  firstName,
  lastName,
  email,
}: {
  firstName: string;
  lastName: string;
  email: string;
}) {
  return `${firstName} ${lastName}`.trim() || email;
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
