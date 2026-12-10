import { t } from 'i18next';
import { Lock } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';

import { tabsTriggerVariants } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

import { AdminTab } from './admin-sections';

export function AdminTabs({ tabs, label }: AdminTabsProps) {
  const { search } = useLocation();
  const keptSearch = keepSearch(search);
  return (
    <nav
      aria-label={label}
      data-slot="admin-tabs"
      className="flex shrink-0 overflow-x-auto border-b border-gray-6 [scrollbar-width:none] mask-r-from-[calc(100%-2rem)] sm:mask-none"
    >
      <div className="flex gap-4">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={{ pathname: tab.to, search: keptSearch }}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                tabsTriggerVariants({ variant: 'outline' }),
                'h-9 shrink-0 gap-1.5 whitespace-nowrap px-0 text-gray-11 hover:text-gray-12 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9',
                isActive && 'border-gray-12 text-gray-12',
              )
            }
          >
            {tab.label}
            {tab.locked && (
              <>
                <Lock aria-hidden className="size-3.5 text-gray-11" />
                <span className="sr-only">{t('Requires a plan upgrade')}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function keepSearch(search: string): string {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams(
    [...params].filter(([key]) => KEPT_SEARCH_KEYS.includes(key)),
  ).toString();
  return kept === '' ? '' : `?${kept}`;
}

const KEPT_SEARCH_KEYS = ['month'];

type AdminTabsProps = {
  tabs: AdminTab[];
  label: string;
};
