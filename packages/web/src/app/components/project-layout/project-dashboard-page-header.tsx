import { isNil, Permission } from '@activepieces/core-utils';
import {
  ApFlagId,
  PlatformRole,
  ProjectType,
  UserStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { UsersRound } from 'lucide-react';
import { useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { SettingsIcon } from '@/components/icons/settings';
import { UserRoundPlusIcon } from '@/components/icons/user-round-plus';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { InviteUserDialog, projectMembersHooks } from '@/features/members';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';

import { ProjectSettingsDialog } from '../project-settings';

export const ProjectHeaderActions = () => {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { platform } = platformHooks.useCurrentPlatform();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpenByUser, setSettingsOpenByUser] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>('general');
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedTab = settingsTabOf(searchParams.get(SETTINGS_PARAM));
  const settingsOpen = settingsOpenByUser || linkedTab !== null;
  const setSettingsOpen = (open: boolean) => {
    setSettingsOpenByUser(open);
    if (open || linkedTab === null) return;
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete(SETTINGS_PARAM);
        return next;
      },
      { replace: true, state: location.state },
    );
  };
  const { projectMembers, hasMore } = projectMembersHooks.useProjectMembers();
  const activeProjectMembers = projectMembers?.filter(
    (member) => member.user.status === UserStatus.ACTIVE,
  );
  const { checkAccess } = useAuthorization();
  const { data: user } = userHooks.useCurrentUser();
  const userHasPermissionToReadProjectMembers = checkAccess(
    Permission.READ_PROJECT_MEMBER,
  );

  const { data: showProjectMembersFlag } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );

  const userHasPermissionToInviteUser = checkAccess(
    Permission.WRITE_INVITATION,
  );

  const showProjectMembersIcons =
    showProjectMembersFlag &&
    userHasPermissionToReadProjectMembers &&
    !isNil(activeProjectMembers) &&
    project.type === ProjectType.TEAM;

  const userCanInviteToProject =
    userHasPermissionToInviteUser &&
    project.type === ProjectType.TEAM &&
    platform.plan.projectRolesEnabled;
  const userCanInviteToPlatform = user?.platformRole === PlatformRole.ADMIN;
  const showInviteUserButton =
    userCanInviteToProject || userCanInviteToPlatform;
  const isProjectPage = location.pathname.includes('/projects/');

  const hasGeneralSettings =
    project.type === ProjectType.TEAM ||
    (platform.plan.embeddingEnabled &&
      user?.platformRole === PlatformRole.ADMIN);

  const getFirstAvailableTab = (): SettingsTab => {
    if (hasGeneralSettings) return 'general';
    if (
      project.type === ProjectType.TEAM &&
      showProjectMembersFlag &&
      userHasPermissionToReadProjectMembers
    )
      return 'members';
    return 'pieces';
  };

  const [addTipOpen, setAddTipOpen] = useState(false);
  const addLabelRef = useRef<HTMLSpanElement>(null);

  const rightContent = isProjectPage ? (
    <div className="ml-auto flex shrink-0 items-center gap-3 pb-2.75">
      {showProjectMembersIcons && (
        <Button
          variant="ghost"
          className="gap-2 @max-[39rem]/project-tabs:hidden"
          data-testid="project-members-button"
          aria-label={`View ${activeProjectMembers?.length} team member${
            activeProjectMembers?.length !== 1 ? 's' : ''
          }`}
          onClick={() => {
            setSettingsInitialTab('members');
            setSettingsOpen(true);
          }}
        >
          <UsersRound className="w-4 h-4" />
          <span className="text-sm font-medium">
            {activeProjectMembers?.length}
            {hasMore && '+'}
          </span>
        </Button>
      )}
      {showInviteUserButton && (
        <Tooltip
          open={addTipOpen}
          onOpenChange={(next) =>
            setAddTipOpen(next && addLabelRef.current?.offsetParent === null)
          }
        >
          <TooltipTrigger asChild>
            <AnimatedIconButton
              icon={UserRoundPlusIcon}
              iconSize={16}
              variant="ghost"
              size="sm"
              onClick={() => setInviteOpen(true)}
              aria-label={t('Add Members')}
            >
              <span
                ref={addLabelRef}
                className="text-sm font-medium @max-[45.5rem]/project-tabs:hidden"
              >
                {t('Add Members')}
              </span>
            </AnimatedIconButton>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t('Add Members')}</TooltipContent>
        </Tooltip>
      )}
      <AnimatedIconButton
        icon={SettingsIcon}
        iconSize={16}
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={t('Project settings')}
        data-testid="project-settings-button"
        onClick={() => {
          setSettingsInitialTab(getFirstAvailableTab());
          setSettingsOpen(true);
        }}
      />
    </div>
  ) : null;

  return (
    <>
      {rightContent}
      <InviteUserDialog open={inviteOpen} setOpen={setInviteOpen} />
      <ProjectSettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        initialTab={linkedTab ?? settingsInitialTab}
      />
    </>
  );
};

function settingsTabOf(value: string | null): SettingsTab | null {
  return SETTINGS_TABS.find((tab) => tab === value) ?? null;
}

const SETTINGS_PARAM = 'settings';

type SettingsTab = 'general' | 'members' | 'alerts' | 'pieces' | 'environment';

const SETTINGS_TABS: SettingsTab[] = [
  'general',
  'members',
  'alerts',
  'pieces',
  'environment',
];
