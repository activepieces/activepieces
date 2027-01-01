import { PlatformAnalyticsReport } from '@activepieces/shared';
import { t } from 'i18next';
import { Clock } from 'lucide-react';

import { formatUtils } from '@/lib/format-utils';

import { impactRunsUtils } from '../lib/impact-runs-utils';

import { AnalyticsAreaChart } from './analytics-area-chart';

type TimeSavedChartProps = {
  report?: PlatformAnalyticsReport;
};

export function TimeSavedChart({ report }: TimeSavedChartProps) {
  const chartData = report
    ? impactRunsUtils
        .sumTimeSavedByDay({ runs: report.runs, flows: report.flows })
        .map(({ day, total }) => ({ date: day, minutesSaved: total }))
    : [];

  return (
    <AnalyticsAreaChart
      title={t('Time Saved Over Time')}
      subtitle={t('Track how much time your automations are saving')}
      tooltipLabel={t('Time Saved')}
      dataKey="minutesSaved"
      color="var(--swatch-8-mark)"
      gradientId="fillTimeSaved"
      chartData={chartData}
      isLoading={!report}
      emptyIcon={<Clock className="h-10 w-10 text-gray-9" />}
      emptyText={t(
        'No time saved yet. Data will appear here once your flows start running.',
      )}
      downloadFilename="time-saved"
      yAxisFormatter={(v) => formatUtils.formatToHoursAndMinutes(v)}
      tooltipFormatter={(v) => formatUtils.formatToHoursAndMinutes(v)}
    />
  );
}
