import { PlatformMetricsLive } from '@activepieces/shared';
import { t } from 'i18next';
import { Activity, Loader2 } from 'lucide-react';

import { StatCard, StatGrid, adminSurface } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { formatUtils } from '@/lib/format-utils';

import { StuckJobsTable } from './stuck-jobs-table';

type QueueTabProps = {
  live: PlatformMetricsLive | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
};

export function QueueTab({ live, isLoading, isError, onRetry }: QueueTabProps) {
  if (isError) {
    return (
      <DataFetchErrorState
        entity={t('jobs')}
        onRetry={onRetry}
        className={adminSurface.card}
      />
    );
  }

  return (
    <>
      <StatGrid columns={2}>
        <StatCard
          icon={<Activity />}
          label={t('Running')}
          valueTestId="health-queue-running"
          info={t('Jobs currently executing on workers')}
          value={isLoading ? '—' : formatUtils.formatNumber(live?.running ?? 0)}
        />
        <StatCard
          icon={<Loader2 />}
          label={t('Queued')}
          valueTestId="health-queue-queued"
          info={t('Jobs waiting in the queue')}
          value={isLoading ? '—' : formatUtils.formatNumber(live?.queued ?? 0)}
        />
      </StatGrid>

      <StuckJobsTable stuckJobs={live?.stuckJobs} isLoading={isLoading} />
    </>
  );
}
