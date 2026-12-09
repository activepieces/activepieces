import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { XERO_URLS, xeroApi, xeroInput } from '../common/client';
import { aiInput } from '../common/ai-props';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroCreateManualJournal = createAction({
  auth: xeroAuth,
  name: 'xero_create_manual_journal',
  classification: 'WRITE',
  displayName: 'Create Manual Journal',
  description: 'Creates a manual journal with balanced debit and credit lines.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a manual journal from journal lines where positive LineAmount values are debits and negative values are credits; the lines must add up to exactly zero and are checked before anything is sent. Saved as DRAFT unless Status is POSTED. Not idempotent: each call creates another journal.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.manualJournal,
  props: {
    tenant_id: props.tenant_id,
    narration: Property.ShortText({ displayName: 'Narration', description: 'Shown on the journal, for example Accruals.', required: true }),
    journal_lines: Property.Json({
      displayName: 'Journal Lines',
      description:
        'A JSON array of lines with LineAmount and AccountCode; positive amounts are debits, negative are credits, total 0.',
      required: true,
    }),
    date: Property.ShortText({ displayName: 'Date', description: 'YYYY-MM-DD. Defaults to today.', placeholder: '2026-01-31', width: 'half', required: false }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      width: 'half',
      required: false,
      defaultValue: 'DRAFT',
      options: { options: [{ label: 'Draft', value: 'DRAFT' }, { label: 'Posted', value: 'POSTED' }] },
    }),
    line_amount_types: Property.StaticDropdown({
      displayName: 'Line Amount Types',
      description: 'Whether unit amounts include tax.',
      required: false,
      options: {
        options: [
          { label: 'Tax Exclusive', value: 'Exclusive' },
          { label: 'Tax Inclusive', value: 'Inclusive' },
          { label: 'No Tax', value: 'NoTax' },
        ],
      },
    }),
    show_on_cash_basis_reports: Property.Checkbox({ displayName: 'Show on Cash Basis Reports', advanced: true, required: false }),
  },
  propertyGroups: [
    {
      key: 'journal',
      display: 'section',
      label: 'Journal',
      icon: 'file',
      props: ['tenant_id', 'narration', 'date', 'status'],
    },
    {
      key: 'lines',
      display: 'section',
      label: 'Lines',
      icon: 'tag',
      props: ['journal_lines', 'line_amount_types'],
    },
  ],
  async run(context) {
    const values = context.propsValue;
    const narration = xeroInput.requiredText({ value: values.narration, field: 'Narration' });
    const journalLines = aiInput.parseJournalLines({ value: values.journal_lines });
    const date = xeroInput.parseDateInput({ value: values.date, field: 'Date' });
    const body = await xeroApi.request<unknown>({
      accessToken: context.auth.access_token,
      tenantId: values.tenant_id,
      method: HttpMethod.PUT,
      url: `${XERO_URLS.api}/ManualJournals`,
      body: {
        ManualJournals: [
          {
            Narration: narration,
            JournalLines: journalLines,
            ...(date ? { Date: date } : {}),
            ...(values.status ? { Status: values.status } : {}),
            ...(values.line_amount_types ? { LineAmountTypes: values.line_amount_types } : {}),
            ...(typeof values.show_on_cash_basis_reports === 'boolean' ? { ShowOnCashBasisReports: values.show_on_cash_basis_reports } : {}),
          },
        ],
      },
      operation: 'create manual journal',
    });
    return xeroApi.firstRecord({ body, key: 'ManualJournals', operation: 'create manual journal' });
  },
});
