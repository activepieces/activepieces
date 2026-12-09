import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { XERO_URLS, xeroApi, xeroInput } from '../common/client';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroSearchInvoices = createAction({
  auth: xeroAuth,
  name: 'xero_search_invoices',
  classification: 'SEARCH',
  displayName: 'Search Invoices',
  description: 'Searches sales invoices and bills, one page at a time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches sales invoices (ACCREC) and supplier bills (ACCPAY) by type, statuses, contact ID, invoice date range or a free-text term, newest first, and returns one page with a hasMore flag; request the next page to continue. Use Get Invoice when you already have the ID or number. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.invoicesPage,
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['tenant_id', 'type', 'statuses', 'contact_id', 'search_term', 'summary_only'],
    },
    {
      key: 'dates',
      display: 'section',
      label: 'Dates',
      icon: 'calendar',
      props: ['date_from', 'date_to'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['page', 'page_size'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    type: Property.StaticDropdown({
      displayName: 'Type',
      description: 'Empty: both.',
      required: false,
      options: {
        options: [
          { label: 'Sales Invoice', value: 'ACCREC' },
          { label: 'Bill', value: 'ACCPAY' },
        ],
      },
    }),
    statuses: Property.StaticMultiSelectDropdown({
      displayName: 'Statuses',
      description: 'Only these statuses. Empty: all.',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT' },
          { label: 'Submitted', value: 'SUBMITTED' },
          { label: 'Authorised', value: 'AUTHORISED' },
          { label: 'Paid', value: 'PAID' },
          { label: 'Voided', value: 'VOIDED' },
          { label: 'Deleted', value: 'DELETED' },
        ],
      },
    }),
    contact_id: Property.ShortText({
      displayName: 'Contact ID',
      description: 'Only invoices for this Xero ContactID. Use Find Contact to get it.',
      required: false,
    }),
    date_from: Property.ShortText({ displayName: 'Date From', description: 'Invoice date, YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
    date_to: Property.ShortText({ displayName: 'Date To', description: 'Invoice date, YYYY-MM-DD.', placeholder: '2026-01-31', required: false, width: 'half' }),
    search_term: Property.ShortText({
      displayName: 'Search Term',
      description: 'Partial match on number or reference.',
      placeholder: 'INV-0042',
      required: false,
    }),
    summary_only: Property.Checkbox({
      displayName: 'Summary Only',
      description: 'On: faster, without line items.',
      required: false,
      defaultValue: true,
    }),
    page: Property.Number({ displayName: 'Page', description: 'Page number, starting at 1.', required: false, defaultValue: 1, width: 'half' }),
    page_size: Property.Number({ displayName: 'Page Size', description: 'Results per page, 1 to 100.', required: false, defaultValue: 100, width: 'half' }),
  },
  async run(context) {
    const { tenant_id, type, statuses, contact_id, date_from, date_to, search_term, summary_only, page, page_size } = context.propsValue;
    const paging = xeroInput.pageParams({ page, pageSize: page_size, maxPageSize: 100 });
    const from = xeroInput.parseDateInput({ value: date_from, field: 'Date From' });
    const to = xeroInput.parseDateInput({ value: date_to, field: 'Date To' });
    const contactId = xeroInput.trimmedOrUndefined({ value: contact_id });
    const term = xeroInput.trimmedOrUndefined({ value: search_term });
    const where = [
      ...(type ? [`Type==${xeroInput.whereString({ value: type })}`] : []),
      ...(from ? [`Date>=${xeroInput.whereDate({ value: from })}`] : []),
      ...(to ? [`Date<=${xeroInput.whereDate({ value: to })}`] : []),
    ];
    const body = await xeroApi.request<unknown>({
      accessToken: context.auth.access_token,
      tenantId: tenant_id,
      method: HttpMethod.GET,
      url: `${XERO_URLS.api}/Invoices`,
      queryParams: {
        page: String(paging.page),
        pageSize: String(paging.pageSize),
        order: 'Date DESC',
        unitdp: '4',
        ...(summary_only === false ? {} : { summaryOnly: 'true' }),
        ...(where.length > 0 ? { where: where.join(' AND ') } : {}),
        ...(statuses && statuses.length > 0 ? { Statuses: statuses.join(',') } : {}),
        ...(contactId ? { ContactIDs: contactId } : {}),
        ...(term ? { searchTerm: term } : {}),
      },
      operation: 'search invoices',
    });
    return xeroApi.pageResult({ body, key: 'Invoices', ...paging });
  },
});
