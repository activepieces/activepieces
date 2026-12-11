import { FlowStatus, isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';

import { recordAccess } from '@/app/components/global-search/access-history';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  NameCell,
  automationsItemHref,
} from '@/features/automations/components/automations-table';
import { usePinnedItems } from '@/features/automations/hooks/use-pinned-items';
import { ListItem } from '@/features/automations/lib/types';
import { useIsMobile } from '@/hooks/use-mobile';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';

import { HomeSection, SectionLink } from './home-section';

export function RecentWork({
  items,
  isLoading,
  isLoadingError,
  onRetry,
}: {
  items: ListItem[];
  isLoading: boolean;
  isLoadingError: boolean;
  onRetry: () => Promise<unknown>;
}) {
  const { pinnedIds, isPinned, togglePin } = usePinnedItems();
  const isMobile = useIsMobile();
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
      title={t('Recent')}
      action={
        <SectionLink
          to={authenticationSession.appendProjectRoutePrefix('/automations')}
        >
          {t('All automations')}
        </SectionLink>
      }
    >
      {isLoadingError ? (
        <div className="flex min-h-14 items-center border-b border-gray-6 px-4 py-2">
          <DataFetchErrorState
            variant="inline"
            entity={t('recent work')}
            onRetry={onRetry}
          />
        </div>
      ) : (
        <ul>
          {isLoading
            ? Array.from({ length: RECENT_COUNT }).map((_, index) => (
                <li
                  key={index}
                  className="flex min-h-11 items-center border-b border-gray-6 px-4 py-1.5"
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
                      compact={isMobile}
                      item={item}
                      pinned={isPinned(item.id)}
                      onTogglePin={() => togglePin(item.id)}
                      onOpen={() => recordOpen(item)}
                    />
                  </div>
                  <UpdatedAt date={new Date(item.updated)} />
                  <span className="w-24 shrink-0 truncate text-right text-gray-11">
                    {itemStateLabel(item)}
                  </span>
                </li>
              ))}
        </ul>
      )}
    </HomeSection>
  );
}

function UpdatedAt({ date }: { date: Date }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="relative z-10 hidden shrink-0 text-gray-11 tabular-nums sm:inline">
          {t('Updated {time}', { time: formatUtils.formatDate(date) })}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <p>{formatUtils.formatDateWithTime(date, true)}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function itemStateLabel(item: ListItem): string {
  if (item.type === 'table') {
    return t('Table');
  }
  if (item.type === 'agent') {
    return t('Agent');
  }
  if (isNil(item.data.publishedVersionId)) {
    return t('Not published');
  }
  return item.data.status === FlowStatus.ENABLED ? t('On') : t('Off');
}

function recordOpen(item: ListItem) {
  if (item.type === 'agent') {
    return;
  }
  recordAccess({
    id: `${item.type}-${item.id}`,
    type: item.type,
    label: item.name,
    href: automationsItemHref(item),
    status: item.type === 'flow' ? item.data.status : null,
    folderName: null,
    projectName: null,
  });
}

const RECENT_COUNT = 5;
