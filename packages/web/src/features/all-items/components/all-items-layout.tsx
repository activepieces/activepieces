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
  title,
  count,
  controls,
  action,
  children,
}: {
  title: string;
  count: number;
  controls: ReactNode;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <section className="flex w-full flex-col gap-5 px-12 pb-12 pt-10">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-baseline gap-2">
              <h2 className="text-xl font-semibold leading-6 tracking-tight">
                {title}
              </h2>
              <span
                className="text-base leading-4.5 text-gray-11"
                data-testid="all-items-count"
              >
                {count}
              </span>
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-3">
              {controls}
              {action}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-10">{children}</div>
      </section>
    </div>
  );
}

export function AllItemsStatus({
  isLoading,
  isError,
  entity,
  emptyTitle,
  emptyDescription,
  onRetry,
}: {
  isLoading: boolean;
  isError: boolean;
  entity: string;
  emptyTitle: string;
  emptyDescription?: string;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <Skeleton key={index} className="h-48 rounded-xl" />
        ))}
      </div>
    );
  }
  if (isError) {
    return <DataFetchErrorState entity={entity} onRetry={onRetry} />;
  }
  return (
    <Empty className="min-h-64 rounded-lg border" data-testid="all-items-empty">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchX />
        </EmptyMedia>
        <EmptyTitle>{emptyTitle}</EmptyTitle>
        <EmptyDescription>
          {emptyDescription ?? t('Try another search or clear the filters.')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

const SKELETON_CARDS = 6;
