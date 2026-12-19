import { t } from 'i18next';
import { BookOpen, Sparkles } from 'lucide-react';
import { Fragment, useEffect, useSyncExternalStore } from 'react';

import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { cn } from '@/lib/utils';

import { usePlatformNavTrail } from '../sidebar/platform';

export function SettingsHeaderBar() {
  const trail = usePlatformNavTrail();
  const tail = useSyncExternalStore(crumbTail.subscribe, crumbTail.get);
  const chatOn = useChatOn();
  const crumbs = [t('Settings'), ...trail, ...(tail ? [tail] : [])];

  return (
    <div className="flex h-13 shrink-0 items-center justify-between gap-4 px-2 max-md:hidden">
      <nav
        aria-label={t('Breadcrumb')}
        className="flex min-w-0 items-center gap-2 text-sm leading-5"
      >
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <Fragment key={`${index}-${crumb}`}>
              {index > 0 && (
                <span aria-hidden className="text-gray-9">
                  /
                </span>
              )}
              <span
                aria-current={last ? 'page' : undefined}
                className={cn(
                  'truncate',
                  last ? 'font-medium text-gray-12' : 'text-gray-11'
                )}
              >
                {crumb}
              </span>
            </Fragment>
          );
        })}
      </nav>
      <div className="flex shrink-0 items-center gap-2">
        <a
          href="https://www.activepieces.com/docs"
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] leading-[18px] text-gray-11 hover:bg-gray-3 hover:text-gray-12"
        >
          <BookOpen className="size-3.5" />
          {t('Docs')}
        </a>
        {chatOn && (
          <button
            type="button"
            onClick={() => useChatPanel.getState().setOpen(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-gray-6 bg-panel px-2.5 text-[13px] leading-[18px] font-medium text-gray-12 shadow-panel hover:bg-gray-2"
          >
            <Sparkles className="size-3.5 text-accent-9" />
            {t('Ask AI')}
          </button>
        )}
      </div>
    </div>
  );
}

export function useSettingsCrumb(label: string | null | undefined) {
  useEffect(() => {
    crumbTail.set(label ?? null);
    return () => crumbTail.set(null);
  }, [label]);
}

const crumbTail = (() => {
  let value: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: string | null) => {
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();
