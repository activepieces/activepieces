import { Property, createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroInput } from '../common/client';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroFindInvoice = createAction({
  auth: xeroAuth,
  name: 'xero_find_invoice',
  classification: 'SEARCH',
  displayName: 'Find Invoice',
  description: 'Finds an invoice by number or reference.',
  audience: 'both',
  aiMetadata: {
    description:
      'Look up Xero invoices by exact invoice number, exact reference, or a fuzzy search term, optionally filtered to sales invoices (ACCREC) or bills (ACCPAY). Read-only and idempotent; use it to resolve an invoice ID before recording a payment, sending, or allocating a credit note. The search-term mode matches invoice number or reference more loosely than the exact modes.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.invoiceEnvelope,
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['tenant_id', 'search_by', 'value', 'type_filter', 'summary_only', 'page'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    search_by: Property.StaticDropdown({
      displayName: 'Search By',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Number', value: 'INVOICE_NUMBER', description: 'Exact match', icon: 'file' },
          { label: 'Reference', value: 'REFERENCE', description: 'Exact match', icon: 'tag' },
          { label: 'Search Term', value: 'SEARCH_TERM', description: 'Broad search', icon: 'filter' },
        ],
      },
      defaultValue: 'INVOICE_NUMBER',
    }),
    value: Property.ShortText({
      displayName: 'Value',
      description: 'Invoice Number, Reference, or Search Term.',
      required: true,
    }),
    type_filter: Property.StaticDropdown({
      displayName: 'Type Filter',
      description: 'Empty: both.',
      required: false,
      options: {
        options: [
          { label: 'Sales Invoice', value: 'ACCREC' },
          { label: 'Bill', value: 'ACCPAY' },
        ],
      },
    }),
    summary_only: Property.Checkbox({
      displayName: 'Summary Only',
      description: 'On: faster, without line items.',
      required: false,
      defaultValue: true,
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Page number, starting at 1.',
      required: false,
    }),
  },
  async run(context) {
    const { tenant_id, search_by, value, type_filter, summary_only, page } =
      context.propsValue as any;

    const baseUrl = 'https://api.xero.com/api.xro/2.0/Invoices';

    const params: string[] = [];
    if (summary_only) params.push('summaryOnly=true');
    if (page) params.push(`page=${encodeURIComponent(page)}`);

    // Build where clause
    const whereClauses: string[] = [];
    if (type_filter) {
      whereClauses.push(`Type=="${type_filter}"`);
    }

    if (search_by === 'INVOICE_NUMBER') {
      whereClauses.push(`InvoiceNumber=${xeroInput.whereString({ value })}`);
    } else if (search_by === 'REFERENCE') {
      whereClauses.push(`Reference=${xeroInput.whereString({ value })}`);
    } else if (search_by === 'SEARCH_TERM') {
      params.push(`SearchTerm=${encodeURIComponent(value)}`);
    }

    if (whereClauses.length > 0) {
      const where = whereClauses.join(' AND ');
      params.push(`where=${encodeURIComponent(where)}`);
    }

    const url = params.length ? `${baseUrl}?${params.join('&')}` : baseUrl;

    const request: HttpRequest = {
      method: HttpMethod.GET,
      url,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
      },
      headers: { 'Xero-Tenant-Id': tenant_id },
    };

    const result = await httpClient.sendRequest(request);
    if (result.status === 200) {
      return result.body;
    }
    return result;
  },
});


