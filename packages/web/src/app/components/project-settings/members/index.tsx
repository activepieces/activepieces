import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Fragment, useCallback, useState } from 'react';
import { useDebounce } from 'use-debounce';

import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { SearchInput } from '@/components/custom/search-input';
import { LoadingSpinner } from '@/components/custom/spinner';
import { UserRoundPlusIcon } from '@/components/icons/user-round-plus';
import { Skeleton } from '@/components/ui/skeleton';
import { InviteUserDialog } from '@/features/members';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

import { MemberRow, MembersListHeader } from './columns';
import { useMemberRows } from './use-member-rows';

export const MembersSettings = () => {
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const [inviteOpen, setInviteOpen] = useState(false);
  const { checkAccess } = useAuthorization();
  const isMobile = useIsMobile();
  const canInvite = checkAccess(Permission.WRITE_INVITATION);
  const {
    rows,
    isLoading,
    isError,
    isSearching,
    hasMore,
    isLoadingMore,
    loadMoreFailed,
    loadMore,
    retry,
    refetch,
  } = useMemberRows({ search: debouncedSearch });

  const sentinelIndex = Math.max(0, rows.length - SENTINEL_ROWS_FROM_END);
  const watchSentinel = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !hasMore || loadMoreFailed) {
        return;
      }
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      });
      observer.observe(node);
      return () => observer.disconnect();
    },
    [hasMore, loadMoreFailed, loadMore],
  );

  return (
    <div className="flex flex-col pb-6">
      <div className="sticky top-0 z-10 flex h-12 items-start justify-between gap-2 bg-panel">
        <div className="w-65 max-md:w-auto max-md:flex-1">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('Search members')}
            maxLength={MAX_SEARCH_LENGTH}
            data-testid="project-members-search"
          />
        </div>
        {canInvite && (
          <AnimatedIconButton
            icon={UserRoundPlusIcon}
            iconSize={16}
            onClick={() => setInviteOpen(true)}
            data-testid="project-members-add-button"
            aria-label={isMobile ? t('Add Members') : undefined}
          >
            {isMobile ? t('Add') : t('Add Members')}
          </AnimatedIconButton>
        )}
      </div>
      <div role="table" aria-label={t('Members')} className="flex flex-col">
        <MembersListHeader />
        {isLoading ? (
          <MembersSkeleton />
        ) : isError ? (
          <DataFetchErrorState
            entity={t('members')}
            onRetry={retry}
            variant="section"
          />
        ) : rows.length === 0 && !hasMore ? (
          <NoMembers search={debouncedSearch} canInvite={canInvite} />
        ) : (
          <div
            role="rowgroup"
            aria-busy={isSearching}
            className={cn(
              'flex flex-col transition-opacity',
              isSearching && 'opacity-60',
            )}
          >
            {rows.map((row, index) => (
              <Fragment key={`${row.type}-${row.id}`}>
                {index === sentinelIndex && <div ref={watchSentinel} />}
                <MemberRow row={row} refetch={refetch} isMobile={isMobile} />
              </Fragment>
            ))}
            {rows.length === 0 && <div ref={watchSentinel} />}
          </div>
        )}
      </div>
      {isLoadingMore && (
        <div className="flex h-14 items-center justify-center gap-2 text-[13px] text-gray-11">
          <LoadingSpinner className="size-4" />
          {t('Loading more…')}
        </div>
      )}
      {loadMoreFailed && !isError && (
        <DataFetchErrorState
          entity={t('more members')}
          onRetry={retry}
          variant="inline"
          className="h-14 justify-center"
        />
      )}
      <InviteUserDialog
        open={inviteOpen}
        setOpen={setInviteOpen}
        onInviteSuccess={refetch}
      />
    </div>
  );
};

const MembersSkeleton = () => (
  <div className="flex flex-col" data-testid="project-members-loading">
    {Array.from({ length: 5 }, (_, index) => (
      <div
        key={index}
        className="flex h-15 items-center gap-3 border-b border-gray-5"
      >
        <Skeleton className="size-8 rounded-full" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
      </div>
    ))}
  </div>
);

const NoMembers = ({
  search,
  canInvite,
}: {
  search: string;
  canInvite: boolean;
}) => (
  <div className="flex flex-col items-center gap-1 py-16 text-center">
    <p className="text-sm font-medium">
      {search.length > 0
        ? t('No members match “{search}”', { search })
        : t('No members found')}
    </p>
    {canInvite && (
      <p className="text-[13px] text-gray-11">
        {search.length > 0
          ? t('Check the spelling, or add them with Add Members.')
          : t('Start by inviting team members to collaborate.')}
      </p>
    )}
  </div>
);

const SEARCH_DEBOUNCE_MS = 300;
const SENTINEL_ROWS_FROM_END = 5;
const MAX_SEARCH_LENGTH = 100;
