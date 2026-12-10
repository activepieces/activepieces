import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { recordAccess } from '@/app/components/global-search/access-history';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FormattedDate } from '@/components/custom/formatted-date';
import { Skeleton } from '@/components/ui/skeleton';
import {
  FlowOnCell,
  NameCell,
  automationsItemHref,
} from '@/features/automations/components/automations-table';
import { usePinnedItems } from '@/features/automations/hooks/use-pinned-items';
import { FlowListItem } from '@/features/automations/lib/types';
import { authenticationSession } from '@/lib/authentication-session';

import { HomeSection } from './home-section';

export function RecentFlows({
  items,
  isLoading,
  isLoadingError,
  onRetry,
}: {
  items: FlowListItem[];
  isLoading: boolean;
  isLoadingError: boolean;
  onRetry: () => Promise<unknown>;
}) {
  const { pinnedIds, isPinned, togglePin } = usePinnedItems();
  const [pinnedAtLoad] = useState(pinnedIds);
  const recent = [...items]
    .sort(
      (a, b) =>
        Number(pinnedAtLoad.has(b.id)) - Number(pinnedAtLoad.has(a.id)) ||
        b.updated.localeCompare(a.updated),
    )
    .slice(0, RECENT_COUNT);

  return (
    <HomeSection
      title={t('Recent flows')}
      action={
        <Link
          to={authenticationSession.appendProjectRoutePrefix('/flows')}
          className="flex items-center gap-1 rounded-sm text-sm font-medium text-gray-11 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
        >
          {t('All flows')}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      }
    >
      {isLoadingError ? (
        <div className="flex min-h-14 items-center border-b border-gray-6 px-4 py-2">
          <DataFetchErrorState
            variant="inline"
            entity={t('flows')}
            onRetry={onRetry}
          />
        </div>
      ) : (
        <ul>
          {isLoading
            ? Array.from({ length: 3 }).map((_, index) => (
                <li
                  key={index}
                  className="flex h-11 items-center border-b border-gray-6 px-4"
                >
                  <Skeleton className="h-4 w-1/3" />
                </li>
              ))
            : recent.map((item) => (
                <li
                  key={item.id}
                  data-testid="home-recent-flow"
                  className="relative flex min-h-11 items-center gap-4 border-b border-gray-6 px-4 py-1.5 text-sm hover:bg-gray-2"
                >
                  <div className="min-w-0 flex-1">
                    <NameCell
                      item={item}
                      pinned={isPinned(item.id)}
                      onTogglePin={() => togglePin(item.id)}
                      onOpen={() => recordOpen(item)}
                    />
                  </div>
                  <span className="hidden shrink-0 text-gray-11 tabular-nums sm:inline">
                    <FormattedDate
                      date={new Date(item.updated)}
                      className="relative z-10"
                    />
                  </span>
                  <div className="flex w-28 shrink-0 justify-end">
                    <FlowOnCell item={item} />
                  </div>
                </li>
              ))}
        </ul>
      )}
    </HomeSection>
  );
}

function recordOpen(item: FlowListItem) {
  recordAccess({
    id: `${item.type}-${item.id}`,
    type: item.type,
    label: item.name,
    href: automationsItemHref(item),
    status: item.data.status,
    folderName: null,
    projectName: null,
  });
}

const RECENT_COUNT = 5;
