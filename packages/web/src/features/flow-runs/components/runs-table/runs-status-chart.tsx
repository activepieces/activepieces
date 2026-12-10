import { t } from 'i18next';

import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  flowRunQueries,
  RunStatusCategory,
} from '@/features/flow-runs/hooks/flow-run-hooks';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

const DONUT_SIZE = 16;
const DONUT_RADIUS = 5.5;
const DONUT_STROKE = 2;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const DONUT_CENTER = DONUT_SIZE / 2;

function MiniDonut({
  categories,
  total,
}: {
  categories: RunStatusCategory[];
  total: number;
}) {
  let accumulated = 0;
  return (
    <svg
      width={DONUT_SIZE}
      height={DONUT_SIZE}
      viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
    >
      {total === 0 ? (
        <circle
          cx={DONUT_CENTER}
          cy={DONUT_CENTER}
          r={DONUT_RADIUS}
          fill="none"
          stroke="var(--gray-7)"
          strokeWidth={DONUT_STROKE}
        />
      ) : (
        categories.map((cat) => {
          const segmentLength = (cat.count / total) * DONUT_CIRCUMFERENCE;
          const offset = DONUT_CIRCUMFERENCE - accumulated;
          accumulated += segmentLength;
          return (
            <circle
              key={cat.label}
              cx={DONUT_CENTER}
              cy={DONUT_CENTER}
              r={DONUT_RADIUS}
              fill="none"
              stroke="currentColor"
              className={cat.className}
              strokeWidth={DONUT_STROKE}
              strokeDasharray={`${segmentLength} ${
                DONUT_CIRCUMFERENCE - segmentLength
              }`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${DONUT_CENTER} ${DONUT_CENTER})`}
            />
          );
        })
      )}
    </svg>
  );
}

function RunsStatusChart() {
  const { categories, total, refetch } = flowRunQueries.useRunStats();

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          refetch();
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <MiniDonut categories={categories} total={total} />
          {t('Queue status')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-gray-12">
              {t('Last 7 days')}
            </p>
            <p className="text-xs text-gray-11 tabular-nums">
              {t('{count, plural, =1 {1 run} other {# runs}}', {
                count: total,
              })}
            </p>
          </div>

          {total === 0 ? (
            <p className="text-sm text-gray-11">{t('No runs in this period')}</p>
          ) : (
            <>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-3">
                {categories.map((cat) => (
                  <div
                    key={cat.label}
                    className={cn('bg-current', cat.className)}
                    style={{ width: `${(cat.count / total) * 100}%` }}
                  />
                ))}
              </div>
              <ul className="flex flex-col gap-2">
                {categories.map((cat) => (
                  <li
                    key={cat.label}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="flex items-center gap-2 text-gray-12">
                      <span
                        aria-hidden
                        className={cn(
                          'size-2 rounded-full bg-current',
                          cat.className,
                        )}
                      />
                      {categoryLabel(cat.label)}
                    </span>
                    <span className="text-gray-11 tabular-nums">
                      {formatUtils.formatNumberCompact(cat.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function categoryLabel(label: RunStatusCategory['label']): string {
  switch (label) {
    case 'Succeeded':
      return t('Succeeded');
    case 'Failed':
      return t('Failed');
    case 'Running':
      return t('Running');
    case 'Queued':
      return t('Queued');
    case 'Paused':
      return t('Paused');
    case 'Timed out':
      return t('Timed out');
    case 'Stopped':
      return t('Stopped');
  }
}

export { RunsStatusChart };
