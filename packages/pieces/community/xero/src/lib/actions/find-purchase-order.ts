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

export const xeroFindPurchaseOrder = createAction({
  auth: xeroAuth,
  name: 'xero_find_purchase_order',
  classification: 'SEARCH',
  displayName: 'Find Purchase Order',
  description: 'Finds purchase orders by number, reference or ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Look up Xero purchase orders by exact number, exact reference, or GUID ID, with optional filters for contact, status, date range, and paging. Read-only and idempotent; use it to resolve a purchase-order ID or inspect orders before updating one. Searching by ID fetches that single record directly; the other modes run a filtered list query.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.purchaseOrderEnvelope,
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['tenant_id', 'search_by', 'value'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'sliders',
      props: ['contact_id', 'statuses', 'date_from', 'date_to'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'file',
      props: ['order', 'page', 'page_size'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_dropdown(false),
    search_by: Property.StaticDropdown({
      displayName: 'Search By',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Number', value: 'NUMBER', description: 'Exact match', icon: 'file' },
          { label: 'Reference', value: 'REFERENCE', description: 'Exact match', icon: 'tag' },
          { label: 'ID', value: 'ID', description: 'Xero ID', icon: 'code' },
        ],
      },
      defaultValue: 'NUMBER',
    }),
    value: Property.ShortText({
      displayName: 'Value',
      description: 'What to look for, as set in Search By.',
      required: true,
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
          { label: 'Billed', value: 'BILLED' },
          { label: 'Deleted', value: 'DELETED' },
        ],
      },
    }),
    date_from: Property.ShortText({
      displayName: 'Date From',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      required: false,
      width: 'half',
    }),
    date_to: Property.ShortText({
      displayName: 'Date To',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      required: false,
      width: 'half',
    }),
    order: Property.ShortText({
      displayName: 'Sort By',
      description: 'A field name, optionally with DESC.',
      placeholder: 'Date DESC',
      required: false,
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Page number, starting at 1.',
      required: false,
      width: 'half',
    }),
    page_size: Property.Number({
      displayName: 'Page Size',
      description: 'Results per page, 1 to 1000.',
      required: false,
      width: 'half',
    }),
  },
  async run(context) {
    const {
      tenant_id,
      contact_id,
      search_by,
      value,
      statuses,
      date_from,
      date_to,
      order,
      page,
      page_size,
    } = context.propsValue as any;

    const baseUrl = 'https://api.xero.com/api.xro/2.0/PurchaseOrders';

    // If searching by ID, use record filter path for efficiency
    if (search_by === 'ID') {
      const url = `${baseUrl}/${encodeURIComponent(value)}`;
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
      if (result.status === 200) return result.body;
      return result;
    }

    const params: string[] = [];
    if (Array.isArray(statuses) && statuses.length === 1) {
      params.push(`status=${encodeURIComponent(statuses[0])}`);
    }
    if (date_from) params.push(`DateFrom=${encodeURIComponent(date_from)}`);
    if (date_to) params.push(`DateTo=${encodeURIComponent(date_to)}`);
    if (order) params.push(`order=${encodeURIComponent(order)}`);
    if (page) params.push(`page=${encodeURIComponent(page)}`);
    if (page_size) params.push(`pageSize=${encodeURIComponent(page_size)}`);

    // Equality filter using where for non-ID searches
    const whereClauses: string[] = [];
    if (search_by === 'NUMBER') {
      whereClauses.push(`PurchaseOrderNumber==${xeroInput.whereString({ value: String(value) })}`);
    } else if (search_by === 'REFERENCE') {
      whereClauses.push(`Reference==${xeroInput.whereString({ value: String(value) })}`);
    }
    if (contact_id) {
      whereClauses.push(`Contact.ContactID==guid("${contact_id}")`);
    }
    if (Array.isArray(statuses) && statuses.length > 1) {
      const orStatuses = statuses.map((s: string) => `Status=="${s}"`).join(' OR ');
      whereClauses.push(`(${orStatuses})`);
    }
    if (whereClauses.length > 0) {
      params.push(`where=${encodeURIComponent(whereClauses.join(' AND '))}`);
    }

    const url = params.length ? `${baseUrl}?${params.join('&')}` : baseUrl;

    const request: HttpRequest = {
      method: HttpMethod.GET,
      url,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
      },
      headers: {
        'Xero-Tenant-Id': tenant_id,
      },
    };

    const result = await httpClient.sendRequest(request);
    if (result.status === 200) {
      return result.body;
    }
    return result;
  },
});


