import { t } from 'i18next';
import type * as React from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

function DataGridSkeleton({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      role="status"
      aria-label={t('Loading…')}
      data-slot="data-grid-skeleton"
      className={cn('flex min-h-0 w-full flex-1 flex-col gap-3', className)}
      {...props}
    />
  );
}

function DataGridSkeletonToolbar({
  align = 'end',
  actionCount = 4,
  className,
  ...props
}: React.ComponentProps<'div'> & {
  align?: 'start' | 'center' | 'end';
  actionCount?: number;
}) {
  return (
    <div
      data-slot="data-grid-skeleton-toolbar"
      className={cn(
        'flex items-center gap-2',
        {
          'justify-start': align === 'start',
          'justify-center': align === 'center',
          'justify-end': align === 'end',
        },
        className,
      )}
      {...props}
    >
      {Array.from({ length: actionCount }).map((_, index) => (
        <Skeleton key={index} className="size-8 shrink-0" />
      ))}
    </div>
  );
}

function DataGridSkeletonGrid({
  columnCount = 5,
  rowCount = 20,
  columnWidth = 160,
  className,
  ...props
}: React.ComponentProps<'div'> & {
  columnCount?: number;
  rowCount?: number;
  columnWidth?: number;
}) {
  const columns = Array.from({ length: columnCount }, (_, index) => index);
  return (
    <div
      aria-hidden="true"
      data-slot="data-grid-skeleton-grid"
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border',
        className,
      )}
      {...props}
    >
      <div className="flex border-b bg-gray-1">
        {columns.map((column) => (
          <SkeletonCell key={column} width={columnWidth} barClassName="w-1/2" />
        ))}
      </div>
      {Array.from({ length: rowCount }, (_, row) => (
        <div key={row} className="flex border-b">
          {columns.map((column) => (
            <SkeletonCell
              key={column}
              width={columnWidth}
              barClassName={BAR_WIDTHS[(row + column) % BAR_WIDTHS.length]}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function SkeletonCell({
  width,
  barClassName,
}: {
  width: number;
  barClassName: string;
}) {
  return (
    <div
      className="flex h-9 shrink-0 items-center border-e bg-gray-1 px-2"
      style={{ width }}
    >
      <Skeleton className={cn('h-3', barClassName)} />
    </div>
  );
}

const BAR_WIDTHS = ['w-2/3', 'w-1/2', 'w-3/4', 'w-2/5'];

export { DataGridSkeleton, DataGridSkeletonGrid, DataGridSkeletonToolbar };
