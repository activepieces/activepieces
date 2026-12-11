import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Navigate } from 'react-router-dom';

import { AlertsSettings } from '@/app/components/project-settings/alerts';
import { GitSyncSettings } from '@/app/components/project-settings/environment';
import { GeneralSettingsSection } from '@/app/components/project-settings/general/general-section';
import { MembersSettings } from '@/app/components/project-settings/members';
import { PiecesSettings } from '@/app/components/project-settings/pieces';
import {
  AppearanceSettings,
  ProfileSettings,
} from '@/app/routes/account-settings';
import { projectCollectionUtils } from '@/features/projects';
import { SettingsPageId } from '@/features/settings-nav';

import { SettingsPageFrame } from './settings-page-frame';
import { useSettingsNav } from './use-settings-nav';
import { AssistantSettings } from './you/assistant-settings';

export function SettingsPage({ pageId }: { pageId: FramedPageId }) {
  const { pages } = useSettingsNav();
  const { project } = projectCollectionUtils.useCurrentProject();
  const page = pages.find((item) => item.id === pageId);
  if (isNil(page)) {
    return <Navigate to="/settings" replace />;
  }
  if (pageId === 'space-ai-clients') {
    return <Navigate to={`/projects/${project.id}/mcp-server`} replace />;
  }
  return (
    <SettingsPageFrame
      key={`${project.id}-${pageId}`}
      pageId={pageId}
      title={page.label}
      viewOnly={page.viewOnly}
      viewOnlyMessage={
        page.group === 'space' || page.group === 'you'
          ? t('View only · Ask a space admin to edit')
          : undefined
      }
      wide={WIDE_PAGES.includes(pageId)}
    >
      <PageContent pageId={pageId} />
    </SettingsPageFrame>
  );
}

function PageContent({ pageId }: { pageId: FramedPageId }) {
  switch (pageId) {
    case 'profile':
      return <ProfileSettings />;
    case 'appearance':
      return <AppearanceSettings />;
    case 'assistant':
      return <AssistantSettings />;
    case 'space-general':
      return <GeneralSettingsSection />;
    case 'space-members':
      return <MembersSettings />;
    case 'space-alerts':
      return <AlertsSettings />;
    case 'space-apps':
      return <PiecesSettings />;
    case 'space-releases':
      return <GitSyncSettings />;
    case 'space-ai-clients':
      return null;
  }
}

const WIDE_PAGES: FramedPageId[] = ['space-members', 'space-apps'];

export type FramedPageId = Extract<
  SettingsPageId,
  'profile' | 'appearance' | 'assistant' | `space-${string}`
>;
