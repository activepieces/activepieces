import { LucideIcon } from 'lucide-react';
import { ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function AttentionRow({
  icon: Icon,
  iconClassName,
  title,
  meta,
  action,
}: {
  icon: LucideIcon;
  iconClassName: string;
  title: string;
  meta?: string;
  action: ReactNode;
}) {
  return (
    <li
      className="flex min-h-14 items-center gap-3 border-b border-gray-6 px-4 py-2"
      data-testid="home-attention-row"
    >
      <Icon className={cn('size-4 shrink-0', iconClassName)} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col">
        <TextWithTooltip tooltipMessage={title}>
          <p className="truncate text-sm font-medium text-gray-12">{title}</p>
        </TextWithTooltip>
        {meta && (
          <TextWithTooltip tooltipMessage={meta}>
            <p className="text-xs text-gray-11 max-sm:line-clamp-2 sm:truncate">
              {meta}
            </p>
          </TextWithTooltip>
        )}
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}

export function AttentionRowSkeleton() {
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-gray-6 px-4 py-2">
      <Skeleton className="size-4 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Skeleton className="h-4 w-48 max-w-full" />
        <Skeleton className="h-3 w-32 max-w-full" />
      </div>
    </li>
  );
}
