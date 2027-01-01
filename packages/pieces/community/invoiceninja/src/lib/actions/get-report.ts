import { createAction, Property } from '@activepieces/pieces-framework';
import { invoiceninjaAuth } from '../common/auth';
import { invoiceNinjaClient } from '../common/client';
import { invoiceNinjaOutputSchemas } from '../common/output-schemas';
import { invoiceNinjaProps } from '../common/props';
import { invoiceNinjaReports } from '../common/report';

export const getReport = createAction({
  auth: invoiceninjaAuth,
  name: 'getreport_task',
  classification: 'SEARCH',
  displayName: 'Get Report',
  description: 'Runs an Invoice Ninja report and returns its columns and rows.',
  audience: 'human',
  outputSchema: invoiceNinjaOutputSchemas.report,
  propertyGroups: [
    { key: 'report', display: 'section', label: 'Report', icon: 'file', props: ['reportType', 'clientID'] },
    { key: 'range', display: 'section', label: 'Period', icon: 'calendar', props: ['dateRange', 'startDate', 'endDate'] },
  ],
  props: {
    reportType: invoiceNinjaReports.reportProps().report_type,
    dateRange: invoiceNinjaReports.reportProps().date_range,
    startDate: Property.ShortText({
      displayName: 'Start Date',
      description: 'Only used when Date Range is Custom.',
      required: false,
      placeholder: '2026-01-01',
      width: 'half',
    }),
    endDate: Property.ShortText({
      displayName: 'End Date',
      description: 'Only used when Date Range is Custom.',
      required: false,
      placeholder: '2026-01-31',
      width: 'half',
    }),
    clientID: invoiceNinjaProps.clientDropdown({ required: false, displayName: 'Client' }),
    numberOfResults: Property.Number({
      displayName: 'Max Rows',
      description: 'Empty returns every row.',
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = invoiceNinjaClient.optionalInt({ value: propsValue.numberOfResults, label: 'Max Rows', min: 1, max: 100000 });
    const report = await invoiceNinjaReports.runReport({
      auth: auth.props,
      reportType: propsValue.reportType ?? '',
      dateRange: propsValue.dateRange ?? 'all',
      startDate: propsValue.startDate,
      endDate: propsValue.endDate,
      clientId: propsValue.clientID,
    });
    if (limit === undefined || report.rows.length <= limit) return report;
    const rows = report.rows.slice(0, limit);
    return { ...report, rows, rowCount: rows.length };
  },
});
