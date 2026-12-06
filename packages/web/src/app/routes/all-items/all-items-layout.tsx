import { t } from 'i18next';
import { SearchX } from 'lucide-react';
import { ReactNode } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';

export function AllItemsLayout({
  hero,
  listTitle,
  count,
  controls,
  action,
  filters,
  children,
}: {
  hero: ReactNode;
  listTitle: string;
  count: number;
  controls: ReactNode;
  action: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col">
      {hero}
      <section className="flex w-full flex-col gap-5 px-12 pb-12 pt-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-xl font-semibold leading-6 tracking-tight">
                {listTitle}
              </h2>
              <span className="text-base leading-4.5 text-gray-11">
                {count}
              </span>
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-3">
              {controls}
              {action}
            </div>
          </div>
          {filters && (
            <div className="flex flex-wrap items-center gap-2">{filters}</div>
          )}
        </div>
        <div className="flex flex-col gap-10">{children}</div>
      </section>
    </div>
  );
}

export function AllItemsStatus({
  isLoading,
  isError,
  isEmpty,
  entity,
  emptyTitle,
  emptyDescription,
  onRetry,
}: {
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  entity: string;
  emptyTitle: string;
  emptyDescription: string;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-48 rounded-xl" />
        ))}
      </div>
    );
  }
  if (isError) {
    return <DataFetchErrorState entity={entity} onRetry={onRetry} />;
  }
  if (isEmpty) {
    return (
      <Empty className="min-h-64 rounded-lg border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchX />
          </EmptyMedia>
          <EmptyTitle>{emptyTitle}</EmptyTitle>
          <EmptyDescription>{emptyDescription}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return null;
}

export function noMatchesText() {
  return t('Try another search or clear the filters.');
}
