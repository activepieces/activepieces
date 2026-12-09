import { createAction, Property } from '@activepieces/pieces-framework';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroInput } from '../common/client';
import { xeroReports } from '../common/reports';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroGetBalanceSheet = createAction({
  auth: xeroAuth,
  name: 'xero_get_balance_sheet',
  classification: 'READ',
  displayName: 'Get Balance Sheet',
  description: 'Runs the Balance Sheet as at a date, with optional comparisons.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs the Balance Sheet report as at a date (defaults to the end of the current month) and returns flat rows with a section, a label and one value per column, optionally compared with earlier periods. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.report,
  propertyGroups: [
    {
      key: 'period',
      display: 'section',
      label: 'Period',
      icon: 'calendar',
      props: ['tenant_id', 'date', 'timeframe', 'periods'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    date: Property.ShortText({ displayName: 'As At', description: 'YYYY-MM-DD. Defaults to month end.', placeholder: '2026-01-31', required: false }),
    timeframe: Property.StaticDropdown({
      displayName: 'Period Length',
      description: 'Length of each comparison period.',
      required: false,
      width: 'half',
      options: { options: [{ label: 'Month', value: 'MONTH' }, { label: 'Quarter', value: 'QUARTER' }, { label: 'Year', value: 'YEAR' }] },
    }),
    periods: Property.Number({ displayName: 'Comparison Periods', description: 'Earlier periods to compare with, 1 to 11.', required: false, width: 'half' }),
    standard_layout: Property.Checkbox({ displayName: 'Standard Layout', description: 'Ignores custom report layouts.', required: false, advanced: true }),
    payments_only: Property.Checkbox({ displayName: 'Cash Basis', description: 'Counts only paid transactions.', required: false, advanced: true }),
  },
  async run(context) {
    const values = context.propsValue;
    const params = {
      date: xeroInput.parseDateInput({ value: values.date, field: 'As At' }),
      periods: xeroReports.periodsParam({ value: values.periods }),
      timeframe: values.timeframe,
      standardLayout: values.standard_layout,
      paymentsOnly: values.payments_only,
    };
    return xeroReports.fetchReport({
      accessToken: context.auth.access_token,
      tenantId: values.tenant_id,
      report: 'BalanceSheet',
      queryParams: xeroReports.definedParams({ params }),
    });
  },
});
