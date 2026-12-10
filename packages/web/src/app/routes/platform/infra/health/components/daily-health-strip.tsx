import { PlatformMetricsHealthDay } from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { ArrowUpRight } from 'lucide-react';

import { SettingsPanel } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { healthMetricsQueries } from '../lib/health-metrics-hooks';

function isHealthy(day: PlatformMetricsHealthDay): boolean {
  return day.internalErrors === 0 && day.stuckJobs === 0;
}

type DailyHealthStripProps = {
  onSeeRuns: () => void;
};

export function DailyHealthStrip({ onSeeRuns }: DailyHealthStripProps) {
  const { data, isLoading, isLoadingError, refetch } =
    healthMetricsQueries.useHealthHistory();
  const days = data?.days ?? [];

  return (
    <SettingsPanel
      title={t('Daily job health')}
      description={t('Stability of platform jobs over the last 30 days.')}
      action={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('View runs health')}
              onClick={onSeeRuns}
            >
              <ArrowUpRight className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('View runs health')}</TooltipContent>
        </Tooltip>
      }
    >
      {isLoading ? (
        <Skeleton className="h-10 w-full" />
      ) : isLoadingError ? (
        <DataFetchErrorState
          variant="inline"
          entity={t('daily job health')}
          onRetry={refetch}
          className="min-h-10"
        />
      ) : (
        <div className="flex items-end gap-1 h-10">
          {days.map((day) => {
            const healthy = isHealthy(day);
            return (
              <Tooltip key={day.day}>
                <TooltipTrigger asChild>
                  <div
                    className={cn(
                      'flex-1 h-full rounded-md transition-colors',
                      healthy
                        ? 'bg-success-9 hover:bg-success-9/80'
                        : 'bg-danger-9 hover:bg-danger-9/80',
                    )}
                  />
                </TooltipTrigger>
                <TooltipContent className="flex flex-col gap-1.5 min-w-[14rem] p-3 text-sm">
                  <span className="text-sm font-semibold">
                    {dayjs(day.day).format('MMM DD, YYYY')}
                  </span>
                  {healthy ? (
                    <span className="text-gray-1/70">{t('Healthy')}</span>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-6">
                        <span className="text-gray-1/70">
                          {t('Internal errors')}
                        </span>
                        <span className="font-medium tabular-nums">
                          {day.internalErrors}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-6">
                        <span className="text-gray-1/70">
                          {t('Affected flows')}
                        </span>
                        <span className="font-medium tabular-nums">
                          {day.affectedFlows}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-6">
                        <span className="text-gray-1/70">
                          {t('Stuck jobs')}
                        </span>
                        <span className="font-medium tabular-nums">
                          {day.stuckJobs}
                        </span>
                      </div>
                    </div>
                  )}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}
    </SettingsPanel>
  );
}
