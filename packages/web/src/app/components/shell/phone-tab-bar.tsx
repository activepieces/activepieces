import { isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { Search, Sparkles } from 'lucide-react';
import { Link, matchPath, useLocation } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { projectCollectionUtils } from '@/features/projects';
import { cn } from '@/lib/utils';

import { useGlobalSearch } from '../global-search/global-search-context';
import { useProjectNavItems } from '../project-layout/project-nav';

export function PhoneTabBar({ showAssistant }: { showAssistant: boolean }) {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  if (isNil(project)) return null;
  return <PhoneTabs showAssistant={showAssistant} />;
}

function PhoneTabs({ showAssistant }: { showAssistant: boolean }) {
  const assistantOpen = useAssistantPanel((s) => s.open);
  const { pathname } = useLocation();
  const { setOpen: setSearchOpen } = useGlobalSearch();
  const { hideGlobalSearch } = useEmbedding().embedState;
  const tabs = useProjectNavItems().filter((item) =>
    PHONE_TAB_IDS.includes(item.id),
  );
  return (
    <nav
      aria-label={t('Main')}
      className="flex h-14 shrink-0 items-stretch border-t border-gray-6 bg-panel pb-[env(safe-area-inset-bottom)]"
    >
      {tabs.map((tab) => {
        const active =
          matchPath({ path: tab.activeOn ?? tab.to, end: false }, pathname) !==
          null;
        return (
          <Link
            key={tab.id}
            to={tab.to}
            aria-current={active ? 'page' : undefined}
            className={cn(TAB_CLASS, active ? 'text-gray-12' : 'text-gray-11')}
          >
            <tab.icon className="size-5" aria-hidden />
            {tab.label}
          </Link>
        );
      })}
      {!hideGlobalSearch && (
        <button
          type="button"
          className={cn(TAB_CLASS, 'text-gray-11')}
          onClick={() => setSearchOpen(true)}
        >
          <Search className="size-5" aria-hidden />
          {t('Search')}
        </button>
      )}
      {showAssistant && (
        <button
          type="button"
          aria-expanded={assistantOpen}
          className={cn(
            TAB_CLASS,
            assistantOpen ? 'text-gray-12' : 'text-gray-11',
          )}
          onClick={() => useAssistantPanel.getState().setOpen(true)}
        >
          <Sparkles className="size-5" aria-hidden />
          {t('Assistant')}
        </button>
      )}
    </nav>
  );
}

const PHONE_TAB_IDS = ['home', 'flows', 'runs'];

const TAB_CLASS =
  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gray-9';
