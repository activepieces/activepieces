import { createAction, Property } from '@activepieces/pieces-framework';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroInput } from '../common/client';
import { xeroReports } from '../common/reports';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroGetAgedReceivables = createAction({
  auth: xeroAuth,
  name: 'xero_get_aged_receivables',
  classification: 'READ',
  displayName: 'Get Aged Receivables for Contact',
  description: 'What one customer owes you, by invoice and age.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs the Aged Receivables by Contact report for one customer ContactID: each outstanding sales invoice with its amount due and how overdue it is. Use it to chase a customer; use Get Contact for the totals only. Needs a connection created with Xero piece 0.8.0 or later. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.report,
  propertyGroups: [
    {
      key: 'contact',
      display: 'section',
      label: 'Contact',
      icon: 'user',
      props: ['tenant_id', 'contact_id'],
    },
    {
      key: 'dates',
      display: 'section',
      label: 'Dates',
      icon: 'calendar',
      props: ['date', 'from_date', 'to_date'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    contact_id: Property.ShortText({ displayName: 'Contact ID', description: 'The Xero ContactID. Use Find Contact to get it.', required: true }),
    date: Property.ShortText({ displayName: 'As At', description: 'YYYY-MM-DD. Defaults to today.', placeholder: '2026-01-31', required: false }),
    from_date: Property.ShortText({ displayName: 'Invoices From', description: 'Format YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
    to_date: Property.ShortText({ displayName: 'Invoices To', description: 'Format YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
  },
  async run(context) {
    const values = context.propsValue;
    const params = {
      contactId: xeroInput.requiredText({ value: values.contact_id, field: 'Contact ID' }),
      date: xeroInput.parseDateInput({ value: values.date, field: 'As At' }),
      fromDate: xeroInput.parseDateInput({ value: values.from_date, field: 'Invoices From' }),
      toDate: xeroInput.parseDateInput({ value: values.to_date, field: 'Invoices To' }),
    };
    return xeroReports.fetchReport({
      accessToken: context.auth.access_token,
      tenantId: values.tenant_id,
      report: 'AgedReceivablesByContact',
      queryParams: xeroReports.definedParams({ params }),
    });
  },
});
