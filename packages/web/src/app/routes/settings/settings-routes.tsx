import React from 'react';
import { Navigate, useParams } from 'react-router-dom';

import { PageTitle } from '@/app/components/page-title';
import { PlatformAdminGuard } from '@/app/guards/platform-admin-guard';
import { TokenCheckerWrapper } from '@/app/guards/project-route-wrapper';
import { RedirectKeepingLocation } from '@/app/routes/redirect-keeping-location';
import { settingsCatalog, SettingsPageId } from '@/features/settings-nav';
import { shellHandles } from '@/lib/shell-handle';

import { platformLegacyRoutes, platformRoutes } from '../platform-routes';

import { SettingsIndex, SettingsLayout } from './settings-layout';
import type { FramedPageId } from './settings-pages';
import { settingsSections } from './settings-sections';
import { useSettingsNav } from './use-settings-nav';

const SettingsPage = React.lazy(() =>
  import('./settings-pages').then((m) => ({ default: m.SettingsPage })),
);

const FRAMED_TITLES: Record<FramedPageId, string> = {
  profile: 'Profile',
  appearance: 'Appearance',
  assistant: 'Assistant',
  'space-general': 'General',
  'space-members': 'Members',
  'space-alerts': 'Alerts',
  'space-apps': 'Apps',
  'space-releases': 'Releases and Git sync',
  'space-ai-clients': 'AI clients',
};

export const settingsRoutes = [
  {
    path: '/settings',
    handle: shellHandles.settings,
    element: (
      <PageTitle title="Settings">
        <SettingsLayout />
      </PageTitle>
    ),
    children: [
      { index: true, element: <SettingsIndex /> },
      ...settingsCatalog.pages.flatMap((page) =>
        isFramed(page.id)
          ? [
              {
                path: page.path,
                element: (
                  <PageTitle title={FRAMED_TITLES[page.id]}>
                    <SettingsPage pageId={page.id} />
                  </PageTitle>
                ),
              },
            ]
          : [],
      ),
      { path: '/settings/you', element: <Navigate to="/settings" replace /> },
      {
        path: '/settings/space',
        element: <Navigate to="/settings/space/general" replace />,
      },
      {
        path: '/settings/org',
        element: (
          <PlatformAdminGuard>
            <Navigate to="/settings/org/general" replace />
          </PlatformAdminGuard>
        ),
      },
      {
        path: '/settings/system',
        element: <Navigate to="/settings/system/health" replace />,
      },
      ...platformRoutes,
      { path: '/settings/:section', element: <LegacySectionRedirect /> },
      { path: '/settings/*', element: <Navigate to="/settings" replace /> },
    ],
  },
  ...[
    '/projects/:projectId/settings',
    '/projects/:projectId/settings/:section',
  ].map((path) => ({
    path,
    handle: shellHandles.project,
    element: (
      <TokenCheckerWrapper>
        <LegacySectionRedirect />
      </TokenCheckerWrapper>
    ),
  })),
  {
    path: '/account-settings',
    handle: shellHandles.project,
    element: <RedirectKeepingLocation to="/settings/you/profile" />,
  },
  ...platformLegacyRoutes,
];

function isFramed(id: SettingsPageId): id is FramedPageId {
  return Object.hasOwn(FRAMED_TITLES, id);
}

function LegacySectionRedirect() {
  const { section } = useParams<{ section?: string }>();
  if (section === undefined) {
    return <FirstSpacePageRedirect />;
  }
  const resolved = settingsSections.resolve(section);
  if (resolved === null) {
    return <RedirectKeepingLocation to="/settings" />;
  }
  return (
    <RedirectKeepingLocation
      to={`/settings/space/${settingsSections.toPage(resolved)}`}
    />
  );
}

function FirstSpacePageRedirect() {
  const { pages } = useSettingsNav();
  const first = pages.find((page) => page.id.startsWith('space-'));
  return <RedirectKeepingLocation to={first?.path ?? '/settings'} />;
}
