import { t } from 'i18next';
import { Suspense } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { adminSurface } from '@/app/components/admin';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { BackLink } from '@/components/custom/back-link';
import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { useAssistantContext } from '@/features/assistant/assistant-context';
import { assistantPageContexts } from '@/features/assistant/assistant-page-contexts';
import { useSettingHighlightFromUrl } from '@/features/settings-nav';
import { MOBILE_BREAKPOINT } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

import { SettingsRail } from './settings-rail';
import { useSettingsNav } from './use-settings-nav';

export function SettingsLayout() {
  const nav = useSettingsNav();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isIndex = pathname.replace(/\/$/, '') === '/settings';
  useSettingHighlightFromUrl();
  useAssistantContext(assistantPageContexts.settingsContext(pathname));

  return (
    <div className="flex min-h-full flex-col">
      <ProjectPageHeader title={t('Settings')} />
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        {isIndex && (
          <aside className="w-full p-3 md:hidden">
            <SettingsRail nav={nav} />
          </aside>
        )}
        <div
          data-slot="settings-content"
          className={cn(
            'flex min-w-0 flex-1 flex-col',
            adminSurface.page,
            isIndex && 'max-md:hidden',
          )}
        >
          {!isIndex && (
            <BackLink
              label={t('Settings')}
              onClick={() => navigate('/settings')}
              className="px-4 pt-4 md:hidden"
            />
          )}
          <Suspense fallback={<RouteLoadingBar />}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export function SettingsIndex() {
  const nav = useSettingsNav();
  const isMobile = window.innerWidth < MOBILE_BREAKPOINT;
  const first = nav.pages[0];
  if (isMobile || !first) {
    return null;
  }
  return <Navigate to={first.path} replace />;
}
