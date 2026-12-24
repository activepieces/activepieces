import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { shortIoAuth } from '../common/auth';
import { shortIoLinks } from '../common/links';
import { shortIoSchemas } from '../common/output-schemas';
import { domainIdDropdown } from '../common/props';
import { shortIoStats } from '../common/stats';

export const domainStatisticsAction = createAction({
  auth: shortIoAuth,
  name: 'get-domain-statistics',
  classification: 'READ',
  displayName: 'Domain Statistics',
  description: 'Get click and link counts for a domain over a time period.',
  audience: 'human',
  aiMetadata: {
    description:
      'Retrieves aggregate click and link statistics for a whole Short.io domain over a preset period (today, last 7/30 days, this/last month) or a custom start/end date. Custom range requires both dates. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: shortIoSchemas.legacyDomainStats,
  propertyGroups: [
    {
      key: 'report',
      display: 'section',
      label: 'Report',
      icon: 'calendar',
      props: ['domainId', 'period', 'periodInfo', 'startDate', 'endDate'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['tz', 'clicksChartInterval'],
    },
  ],
  props: {
    domainId: {
      ...domainIdDropdown,
      required: true,
      description: 'Domain to report on.',
    },
    period: Property.StaticDropdown({
      displayName: 'Period',
      description: 'Pick Custom Date Range to set your own dates.',
      required: true,
      defaultValue: 'last30',
      options: {
        disabled: false,
        options: [
          { label: 'Today', value: 'today' },
          { label: 'Yesterday', value: 'yesterday' },
          { label: 'Last 7 Days', value: 'last7' },
          { label: 'Last 30 Days', value: 'last30' },
          { label: 'This Month', value: 'month' },
          { label: 'Last Month', value: 'lastmonth' },
          { label: 'All Time', value: 'total' },
          { label: 'Custom Date Range', value: 'custom' },
        ],
      },
    }),
    periodInfo: Property.MarkDown({
      value: 'Start Date and End Date are for Custom Date Range only. Leave them empty otherwise.',
      variant: MarkdownVariant.INFO,
    }),
    startDate: Property.DateTime({
      displayName: 'Start Date',
      description: 'First day of the custom range. Only the day counts.',
      required: false,
      width: 'half',
    }),
    endDate: Property.DateTime({
      displayName: 'End Date',
      description: 'Last day of the custom range. Only the day counts.',
      required: false,
      width: 'half',
    }),
    tz: Property.ShortText({
      displayName: 'Timezone',
      description: 'IANA name for day boundaries. Empty: UTC.',
      placeholder: 'America/New_York',
      required: false,
      width: 'half',
    }),
    clicksChartInterval: Property.StaticDropdown({
      displayName: 'Chart Interval',
      description: 'Bucket size of the clicks chart in the result.',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          { label: 'Hour', value: 'hour' },
          { label: 'Day', value: 'day' },
          { label: 'Week', value: 'week' },
          { label: 'Month', value: 'month' },
        ],
      },
    }),
  },
  async run({ propsValue, auth }) {
    const domain = shortIoLinks.parseDomainProp(propsValue.domainId);
    const stats = await shortIoStats.domainStatistics({
      auth,
      domainId: domain.id,
      period: propsValue.period,
      startDate: propsValue.startDate,
      endDate: propsValue.endDate,
      tz: propsValue.tz,
      clicksChartInterval: propsValue.clicksChartInterval,
      ignoreDatesForPresets: true,
    });
    const clicks = Number(stats['clicks'] ?? 0);
    const links = Number(stats['links'] ?? 0);
    return {
      success: true,
      message: `Retrieved statistics for ${propsValue.period}: ${clicks} clicks across ${links} links`,
      data: stats,
    };
  },
});
