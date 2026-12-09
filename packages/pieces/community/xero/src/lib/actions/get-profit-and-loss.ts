import { createAction, Property } from '@activepieces/pieces-framework';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroInput } from '../common/client';
import { xeroReports } from '../common/reports';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroGetProfitAndLoss = createAction({
  auth: xeroAuth,
  name: 'xero_get_profit_and_loss',
  classification: 'READ',
  displayName: 'Get Profit and Loss',
  description: 'Runs the Profit and Loss for a date range, with optional comparisons.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs the Profit and Loss report for a date range (defaults to the current month) and returns it as flat rows with a section, a label and one value per column, optionally compared with earlier months, quarters or years. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.report,
  propertyGroups: [
    {
      key: 'period',
      display: 'section',
      label: 'Period',
      icon: 'calendar',
      props: ['tenant_id', 'from_date', 'to_date', 'timeframe', 'periods'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    from_date: Property.ShortText({ displayName: 'Date From', description: 'Format YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
    to_date: Property.ShortText({ displayName: 'Date To', description: 'Format YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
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
      fromDate: xeroInput.parseDateInput({ value: values.from_date, field: 'Date From' }),
      toDate: xeroInput.parseDateInput({ value: values.to_date, field: 'Date To' }),
      periods: xeroReports.periodsParam({ value: values.periods }),
      timeframe: values.timeframe,
      standardLayout: values.standard_layout,
      paymentsOnly: values.payments_only,
    };
    return xeroReports.fetchReport({
      accessToken: context.auth.access_token,
      tenantId: values.tenant_id,
      report: 'ProfitAndLoss',
      queryParams: xeroReports.definedParams({ params }),
    });
  },
});
