import { Permission } from '@activepieces/core-utils';
import { ApFlagId, PlatformRole, ProjectType } from '@activepieces/shared';
import { t } from 'i18next';

import { AdminSectionId } from '@/app/components/admin';
import { useAdminNav } from '@/app/components/admin/admin-sections';
import { mcpHooks } from '@/app/components/project-settings/mcp-server/utils/mcp-hooks';
import { useEmbedding } from '@/components/providers/embed-provider';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { projectCollectionUtils } from '@/features/projects';
import {
  OrgAreaId,
  settingsCatalog,
  SettingsGroupId,
  SettingsPage,
  SettingsPageId,
} from '@/features/settings-nav';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';

import { settingsSections } from './settings-sections';

export function useSettingsNav(): SettingsNav {
  const { checkAccess } = useAuthorization();
  const { embedState } = useEmbedding();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { data: projects } = projectCollectionUtils.useAll();
  const { platform } = platformHooks.useCurrentPlatform();
  const platformRole = userHooks.getCurrentUserPlatformRole();
  const isPlatformAdmin = platformRole === PlatformRole.ADMIN;
  const chatEnabled = useAssistantAvailable();
  const adminNav = useAdminNav();
  const { reachesMcp } = mcpHooks.useMcpReach({
    enabled: !embedState.isEmbedded,
  });
  const { data: showAlerts } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_ALERTS,
  );
  const { data: showProjectMembers } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );

  const isTeam = project.type === ProjectType.TEAM;
  const spacesVisible = projects.length >= 2;
  const adminSections = adminNav.flatMap((group) => group.sections);
  const lockedAdmin = new Set(
    adminSections.filter((section) => section.locked).map(({ id }) => id),
  );

  const spaceChecks: Record<SpaceSectionPageId, SpaceCheck> = {
    'space-general': {
      show: settingsSections.hasGeneralSettings({
        isTeam,
        embeddingEnabled: platform.plan.embeddingEnabled,
        isPlatformAdmin,
      }),
      viewOnly: !checkAccess(Permission.WRITE_PROJECT),
    },
    'space-members': {
      show:
        isTeam &&
        checkAccess(Permission.READ_PROJECT_MEMBER) &&
        !!showProjectMembers,
      viewOnly: !checkAccess(Permission.WRITE_INVITATION),
    },
    'space-alerts': {
      show: checkAccess(Permission.READ_ALERT) && !!showAlerts,
      viewOnly:
        !checkAccess(Permission.WRITE_ALERT) ||
        !checkAccess(Permission.WRITE_PROJECT),
    },
    'space-apps': { show: true, viewOnly: false },
    'space-releases': {
      show: checkAccess(Permission.READ_PROJECT_RELEASE),
      viewOnly: !checkAccess(Permission.WRITE_PROJECT_RELEASE),
    },
    'space-ai-clients': {
      show: reachesMcp && !embedState.isEmbedded,
      viewOnly: false,
    },
  };

  const pages: VisibleSettingsPage[] = settingsCatalog.pages.flatMap(
    (page): VisibleSettingsPage[] => {
      const base = {
        ...page,
        label: settingsCatalog.pageLabel(page.id),
        viewOnly: false,
        locked: false,
      };
      switch (page.group) {
        case 'you': {
          const show = page.id !== 'assistant' || chatEnabled;
          return show ? [base] : [];
        }
        case 'space': {
          const check = spaceChecks[page.id];
          if (!check.show) {
            return [];
          }
          const folded = !spacesVisible;
          return [
            {
              ...base,
              group: folded ? 'you' : 'space',
              label: folded
                ? foldedLabel({ id: page.id, label: base.label, isTeam })
                : base.label,
              viewOnly: check.viewOnly,
            },
          ];
        }
        case 'org':
        case 'system': {
          const adminId = ADMIN_SECTION_OF[page.id];
          const exists = adminSections.some(({ id }) => id === adminId);
          if (!isPlatformAdmin || !exists) {
            return [];
          }
          return [{ ...base, locked: lockedAdmin.has(adminId) }];
        }
      }
    },
  );

  const groups: SettingsNavGroup[] = settingsCatalog.groups.flatMap(
    (group): SettingsNavGroup[] => {
      const items = pages.filter((page) => page.group === group);
      if (items.length === 0) {
        return [];
      }
      return [
        { id: group, label: groupLabel({ group, project, isTeam }), items },
      ];
    },
  );

  return {
    groups,
    pages,
    orgAreas: settingsCatalog.orgAreas.flatMap((area) => {
      const items = pages.filter(
        (page) => 'area' in page && page.area === area,
      );
      return items.length === 0
        ? []
        : [{ id: area, label: settingsCatalog.areaLabel(area), items }];
    }),
    spacesVisible,
  };
}

function foldedLabel({
  id,
  label,
  isTeam,
}: {
  id: SpaceSectionPageId;
  label: string;
  isTeam: boolean;
}): string {
  switch (id) {
    case 'space-alerts':
      return t('Notifications');
    case 'space-general':
      return isTeam ? t('Space') : t('Your work');
    default:
      return label;
  }
}

function groupLabel({
  group,
  project,
  isTeam,
}: {
  group: SettingsGroupId;
  project: { displayName: string };
  isTeam: boolean;
}): string {
  switch (group) {
    case 'you':
      return t('You');
    case 'space':
      return isTeam
        ? t('Space · {name}', { name: project.displayName })
        : t('Your work');
    case 'org':
      return t('Organization');
    case 'system':
      return t('System');
  }
}

const ADMIN_SECTION_OF: Record<
  Extract<SettingsPageId, `org-${string}` | `system-${string}`>,
  AdminSectionId
> = {
  'org-general': 'general',
  'org-people': 'members',
  'org-spaces': 'projects',
  'org-apps': 'apps',
  'org-templates': 'templates',
  'org-ai': 'ai',
  'org-mcp': 'mcp',
  'org-connections': 'connections',
  'org-sign-in': 'sign-in',
  'org-audit-log': 'audit-log',
  'org-secret-managers': 'secret-managers',
  'org-api-keys': 'api-keys',
  'org-embedding': 'embedding',
  'org-billing': 'billing',
  'org-analytics': 'analytics',
  'system-health': 'health',
  'system-worker-groups': 'worker-groups',
};

type SpaceSectionPageId = Extract<SettingsPageId, `space-${string}`>;

type SpaceCheck = { show: boolean; viewOnly: boolean };

export type VisibleSettingsPage = Omit<SettingsPage, 'group'> & {
  group: SettingsGroupId;
  label: string;
  viewOnly: boolean;
  locked: boolean;
};

export type SettingsNavGroup = {
  id: SettingsGroupId;
  label: string;
  items: VisibleSettingsPage[];
};

export type SettingsNav = {
  groups: SettingsNavGroup[];
  pages: VisibleSettingsPage[];
  orgAreas: { id: OrgAreaId; label: string; items: VisibleSettingsPage[] }[];
  spacesVisible: boolean;
};
