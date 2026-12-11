import { t } from 'i18next';
import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

import { SidebarUser } from '@/app/components/sidebar/sidebar-user';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from '@/components/ui/sidebar-shadcn';
import { lastPage } from '@/features/settings-nav';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { determineDefaultRoute } from '@/lib/route-utils';

import { SettingsRail } from './settings-rail';
import { useSettingsNav } from './use-settings-nav';

export function SettingsSidebar() {
  const nav = useSettingsNav();
  const { checkAccess } = useAuthorization();
  const previous = lastPage.get();
  const backTo = previous?.path ?? determineDefaultRoute({ checkAccess });
  const backLabel = previous?.title
    ? t('Back to {page}', { page: previous.title })
    : t('Back to app');

  return (
    <Sidebar
      collapsible="none"
      aria-label={t('Settings')}
      className="h-svh shrink-0 max-md:hidden"
    >
      <SidebarHeader className="px-3 pt-3 pb-2">
        <Link
          to={backTo}
          data-testid="settings-back"
          className="flex h-8 min-w-0 items-center gap-2 rounded-lg px-2 text-sm font-medium text-gray-11 outline-none transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-gray-9"
        >
          <ChevronLeft className="size-4 shrink-0" />
          <TextWithTooltip tooltipMessage={backLabel}>
            <span className="truncate">{backLabel}</span>
          </TextWithTooltip>
        </Link>
      </SidebarHeader>
      <SidebarContent className="px-3 pb-3">
        <SettingsRail nav={nav} />
      </SidebarContent>
      <SidebarFooter className="gap-1 overflow-hidden">
        <SidebarUser />
      </SidebarFooter>
    </Sidebar>
  );
}
