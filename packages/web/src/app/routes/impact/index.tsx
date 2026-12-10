import { AnalyticsTimePeriod } from '@activepieces/shared';
import dayjs from 'dayjs';
import { t } from 'i18next';
import { Calendar, LineChart, List, RefreshCcw } from 'lucide-react';
import { useContext } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useEffectOnce } from 'react-use';
import { toast } from 'sonner';

import { AdminPage, AdminPageHeader } from '@/app/components/admin';
import { LockedFeatureGuard } from '@/app/components/locked-feature-guard';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  platformAnalyticsHooks,
  RefreshAnalyticsContext,
} from '@/features/platform-admin';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { cn } from '@/lib/utils';

import { ProjectSelect } from './components/project-select';
import { FlowsDetails } from './details';
import { Summary } from './summary';
import { Trends } from './trends';

const REPORT_TTL_MS = 1000 * 60 * 60 * 24;

type TabValue = 'analytics' | 'details';

export default function ImpactPage() {
  const { platform } = platformHooks.useCurrentPlatform();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedProjectId = searchParams.get('projectId') || undefined;
  const selectedTimePeriod =
    (searchParams.get('timePeriod') as AnalyticsTimePeriod) ||
    AnalyticsTimePeriod.LAST_MONTH;
  const activeTab = (searchParams.get('tab') as TabValue) || 'analytics';

  const { data: projects } = projectCollectionUtils.useAll();
  const { data, isLoading, isError } =
    platformAnalyticsHooks.useAnalyticsTimeBased(
      selectedTimePeriod,
      selectedProjectId,
    );

  const { mutate: refreshAnalytics } =
    platformAnalyticsHooks.useRefreshAnalytics();
  const { isRefreshing } = useContext(RefreshAnalyticsContext);

  const handleProjectChange = (projectId: string) => {
    const newParams = new URLSearchParams(searchParams);
    if (projectId === 'all') {
      newParams.delete('projectId');
    } else {
      newParams.set('projectId', projectId);
    }
    setSearchParams(newParams, { replace: true });
  };

  const handleTimePeriodChange = (timePeriod: string) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set('timePeriod', timePeriod);
    setSearchParams(newParams, { replace: true });
  };

  const handleTabChange = (tab: string) => {
    const newParams = new URLSearchParams(searchParams);
    if (tab === 'analytics') {
      newParams.delete('tab');
    } else {
      newParams.set('tab', tab);
    }
    setSearchParams(newParams, { replace: true });
  };

  useEffectOnce(() => {
    const hasAnalyticsExpired = dayjs(data?.updated)
      .add(REPORT_TTL_MS, 'ms')
      .isBefore(dayjs());
    if (hasAnalyticsExpired && !isRefreshing) {
      refreshAnalytics();
    }
  });

  const report = isLoading ? undefined : data ?? undefined;

  const lock = (
    <LockedFeatureGuard
      featureKey="ANALYTICS"
      locked
      lockTitle={t('Unlock analytics')}
      lockDescription={t(
        'See how much work your flows do and the time they save, across every project.',
      )}
    >
      {null}
    </LockedFeatureGuard>
  );

  if (!platform.plan.analyticsEnabled) {
    return (
      <AdminPage>
        <AdminPageHeader />
        {lock}
      </AdminPage>
    );
  }

  return (
    <AdminPage>
      <AdminPageHeader>
        <span className="flex items-center gap-1 text-sm text-gray-11 tabular-nums">
          {t('Updated {time}', {
            time: dayjs(data?.updated).format('MMM D, h:mm A'),
          })}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t('Refresh analytics')}
                data-testid="impact-refresh"
                onClick={() =>
                  refreshAnalytics(undefined, {
                    onSuccess: () => toast.success(t('Analytics refreshed')),
                  })
                }
                disabled={isRefreshing}
              >
                <RefreshCcw
                  className={cn('size-3.5', isRefreshing && 'animate-spin')}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {t('Refresh analytics · refreshes daily')}
            </TooltipContent>
          </Tooltip>
        </span>
        <Select value={selectedTimePeriod} onValueChange={handleTimePeriodChange}>
          <SelectTrigger size="sm" className="w-auto">
            <Calendar className="size-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent side="bottom" align="end">
            <SelectItem value={AnalyticsTimePeriod.LAST_WEEK}>
              {t('Last 7 days')}
            </SelectItem>
            <SelectItem value={AnalyticsTimePeriod.LAST_MONTH}>
              {t('Last 30 days')}
            </SelectItem>
            <SelectItem value={AnalyticsTimePeriod.LAST_THREE_MONTHS}>
              {t('Last 3 months')}
            </SelectItem>
            <SelectItem value={AnalyticsTimePeriod.LAST_SIX_MONTHS}>
              {t('Last 6 months')}
            </SelectItem>
            <SelectItem value={AnalyticsTimePeriod.LAST_YEAR}>
              {t('Last year')}
            </SelectItem>
          </SelectContent>
        </Select>
        <ProjectSelect
          projects={projects ?? []}
          selectedProjectId={selectedProjectId}
          onProjectChange={handleProjectChange}
        />
      </AdminPageHeader>
      <div className="flex w-full flex-col">
        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="w-full "
        >
          <TabsList
            variant="outline"
            className="w-full border-b border-gray-6"
          >
            <TabsTrigger variant="outline" value="analytics">
              <LineChart className="w-4 h-4 mr-2" />
              {t('Summary')}
            </TabsTrigger>
            <TabsTrigger variant="outline" value="details">
              <List className="w-4 h-4 mr-2" />
              {t('Details')}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="analytics">
            <div
              className="flex flex-col gap-6"
            >
              <Summary report={report ?? undefined} />
              <Trends report={report ?? undefined} />
            </div>
          </TabsContent>

          <TabsContent value="details">
            <FlowsDetails
              report={report}
              isLoading={isLoading}
              isError={isError}
              projects={projects}
            />
          </TabsContent>
        </Tabs>
      </div>
    </AdminPage>
  );
}
