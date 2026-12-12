import { createAction, Property } from '@activepieces/pieces-framework';
import { matomoApi } from '../api';
import { matomoAuth } from '../auth';
import { matomoProps } from '../props';

export const getReportAction = createAction({
  name: 'get_report',
  classification: 'READ',
  auth: matomoAuth,
  displayName: 'Get Report',
  description: 'Read the numbers of a Matomo report for a period',
  audience: 'both',
  aiMetadata: {
    description:
      'Reads one Matomo report for a site and a period, such as visits, goals or top pages. Use to put traffic numbers into a flow. The report is a Matomo API method (VisitsSummary.get, Goals.get, Actions.getPageUrls); the period is day, week, month, year or range; the date is today, yesterday, YYYY-MM-DD, lastN, or two days joined by a comma for a range. Returns one object for a summary report, a list of rows for a table report, and an object keyed by date when the date covers several periods. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    site_id: matomoProps.site({ description: 'The site to read the report of.' }),
    report: matomoProps.report(),
    period: Property.StaticDropdown({
      displayName: 'Period',
      description: 'The length of time the numbers cover.',
      required: true,
      defaultValue: 'day',
      options: {
        options: [
          { label: 'Day', value: 'day' },
          { label: 'Week', value: 'week' },
          { label: 'Month', value: 'month' },
          { label: 'Year', value: 'year' },
          { label: 'Date range', value: 'range' },
        ],
      },
    }),
    date: Property.ShortText({
      displayName: 'Date',
      description:
        'The day the period holds: today, yesterday or YYYY-MM-DD. Use last7 for each of the last 7 periods. For a date range give two days, as 2026-12-01,2026-12-07, or last30.',
      required: true,
      defaultValue: 'yesterday',
    }),
    segment: Property.ShortText({
      displayName: 'Segment',
      description: 'Only count matching visits, as a Matomo segment such as countryCode==us. Leave empty for all visits.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Rows',
      description: 'The most rows to return from a table report. Matomo returns 100 when empty.',
      required: false,
    }),
  },
  async run(context) {
    const auth = context.auth.props;
    const { report, period, date, segment, limit } = context.propsValue;
    return matomoApi.getReport({
      auth,
      siteId: matomoProps.siteOf({ auth, picked: context.propsValue.site_id }),
      report: String(report),
      period,
      date,
      segment,
      limit,
    });
  },
});
