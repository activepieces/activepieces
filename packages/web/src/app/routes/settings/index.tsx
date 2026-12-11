import { isNil, Permission } from '@activepieces/core-utils';
import {
  ApFlagId,
  PlatformRole,
  ProjectType,
  UserStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Navigate, NavLink, useLocation, useParams } from 'react-router-dom';

import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { AlertsSettings } from '@/app/components/project-settings/alerts';
import { GitSyncSettings } from '@/app/components/project-settings/environment';
import { GeneralSettingsSection } from '@/app/components/project-settings/general/general-section';
import { MembersSettings } from '@/app/components/project-settings/members';
import { PiecesSettings } from '@/app/components/project-settings/pieces';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { useAssistantContext } from '@/features/assistant/assistant-context';
import { projectMembersHooks } from '@/features/members';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { settingsSections, SettingsSectionId } from './settings-sections';

export function ProjectSettingsPage() {
  const { section } = useParams<{ section?: string }>();
  const { hash } = useLocation();
  const { project } = projectCollectionUtils.useCurrentProject();
  const sections = useVisibleSections();
  const requested = settingsSections.resolve(section ?? hash.slice(1));
  const active = sections.find((item) => item.id === requested);
  useAssistantContext({
    kind: 'settings',
    id: active?.id,
    label: active
      ? t('Settings · {section}', { section: active.label })
      : t('Settings'),
  });

  if (isNil(active) || section !== active.id) {
    const target = active?.id ?? sections[0]?.id ?? 'apps';
    return (
      <Navigate to={`/projects/${project.id}/settings/${target}`} replace />
    );
  }

  return (
    <div className="flex flex-col pb-12">
      <ProjectPageHeader title={t('Settings')} />
      <div
        className={cn(
          'flex gap-8 pt-2 max-md:flex-col max-md:gap-4',
          DASHBOARD_CONTENT_PADDING_X,
        )}
      >
        <nav aria-label={t('Settings')} className="w-48 shrink-0 max-md:w-auto">
          <ul className="flex flex-col gap-0.5 max-md:flex-row max-md:flex-wrap">
            {sections.map((item) => (
              <li key={item.id} className="shrink-0">
                <NavLink
                  data-testid={`project-settings-tab-${item.id}`}
                  to={`/projects/${project.id}/settings/${item.id}`}
                  className={({ isActive }) =>
                    cn(
                      'flex h-8 items-center justify-between gap-2 rounded-lg px-2.5 text-sm font-medium text-gray-11 transition-colors duration-(--dur-micro) ease-(--ease-ap-out) outline-none hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-gray-9',
                      isActive && 'bg-gray-4 text-gray-12 hover:bg-gray-4',
                    )
                  }
                >
                  {item.label}
                  {item.id === 'members' && <MembersCount />}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <section
          data-slot="settings-section"
          aria-labelledby="settings-section-title"
          className={cn(
            'flex min-w-0 flex-1 flex-col gap-4',
            active.wide ? '' : 'max-w-[720px]',
          )}
        >
          <h2
            id="settings-section-title"
            className="text-base font-semibold text-gray-12"
          >
            {active.label}
          </h2>
          {active.viewOnly && <ViewOnlyNote />}
          <SectionContent id={active.id} key={`${project.id}-${active.id}`} />
        </section>
      </div>
    </div>
  );
}

function SectionContent({ id }: { id: SettingsSectionId }) {
  switch (id) {
    case 'general':
      return <GeneralSettingsSection />;
    case 'members':
      return <MembersSettings />;
    case 'alerts':
      return <AlertsSettings />;
    case 'apps':
      return <PiecesSettings />;
    case 'git-sync':
      return <GitSyncSettings />;
  }
}

function MembersCount() {
  const { projectMembers } = projectMembersHooks.useProjectMembers();
  const count = projectMembers?.filter(
    (member) => member.user.status === UserStatus.ACTIVE,
  ).length;
  if (isNil(count)) {
    return null;
  }
  return (
    <span className="text-xs font-normal tabular-nums text-gray-11">
      {count}
    </span>
  );
}

function useVisibleSections(): VisibleSection[] {
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { platform } = platformHooks.useCurrentPlatform();
  const platformRole = userHooks.getCurrentUserPlatformRole();
  const { data: showAlerts } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_ALERTS,
  );
  const { data: showProjectMembers } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );
  const isTeam = project.type === ProjectType.TEAM;
  const hasGeneralSettings = settingsSections.hasGeneralSettings({
    isTeam,
    embeddingEnabled: platform.plan.embeddingEnabled,
    isPlatformAdmin: platformRole === PlatformRole.ADMIN,
  });
  const candidates: (VisibleSection & { show: boolean })[] = [
    {
      id: 'general',
      label: t('General'),
      show: hasGeneralSettings,
      viewOnly: !checkAccess(Permission.WRITE_PROJECT),
    },
    {
      id: 'members',
      label: t('Members'),
      wide: true,
      viewOnly: !checkAccess(Permission.WRITE_INVITATION),
      show:
        isTeam &&
        checkAccess(Permission.READ_PROJECT_MEMBER) &&
        !!showProjectMembers,
    },
    {
      id: 'alerts',
      label: t('Alerts'),
      viewOnly:
        !checkAccess(Permission.WRITE_ALERT) ||
        !checkAccess(Permission.WRITE_PROJECT),
      show: checkAccess(Permission.READ_ALERT) && !!showAlerts,
    },
    { id: 'apps', label: t('Apps'), wide: true, show: true },
    {
      id: 'git-sync',
      label: t('Git sync'),
      viewOnly: !checkAccess(Permission.WRITE_PROJECT_RELEASE),
      show: checkAccess(Permission.READ_PROJECT_RELEASE),
    },
  ];
  return candidates.flatMap(({ show, ...item }) => (show ? [item] : []));
}

type VisibleSection = {
  id: SettingsSectionId;
  label: string;
  wide?: boolean;
  viewOnly?: boolean;
};
