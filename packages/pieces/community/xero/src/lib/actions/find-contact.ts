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

export const xeroFindContact = createAction({
  auth: xeroAuth,
  name: 'xero_find_contact',
  classification: 'SEARCH',
  displayName: 'Find Contact',
  description: 'Finds contacts by name, account number or a broad search.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only lookup of Xero contacts in a tenant; pick when you need to locate a contact or its ID before invoicing or other operations. Choose the search mode via Search By: exact Name or Account Number, or a broad Search Term for fuzzy matching across fields. Returns matching contacts without modifying anything; supply the tenant ID and use Summary Only / Page for large result sets.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.contactEnvelope,
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['tenant_id', 'search_by', 'value', 'include_archived', 'summary_only', 'page'],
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
          { label: 'Name', value: 'NAME', description: 'Exact match', icon: 'user' },
          { label: 'Account', value: 'ACCOUNT_NUMBER', description: 'Exact number', icon: 'tag' },
          { label: 'Search Term', value: 'SEARCH_TERM', description: 'Broad search', icon: 'filter' },
        ],
      },
      defaultValue: 'NAME',
    }),
    value: Property.ShortText({
      displayName: 'Value',
      description: 'What to look for, as set in Search By.',
      placeholder: 'Acme Ltd',
      required: true,
    }),
    include_archived: Property.Checkbox({
      displayName: 'Include Archived',
      description: 'Also returns archived contacts.',
      required: false,
      defaultValue: false,
    }),
    summary_only: Property.Checkbox({
      displayName: 'Summary Only',
      description: 'On: faster, with fewer fields.',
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
    const {
      tenant_id,
      search_by,
      value,
      include_archived,
      summary_only,
      page,
    } = context.propsValue as any;

    const baseUrl = 'https://api.xero.com/api.xro/2.0/Contacts';

    const params: string[] = [];
    if (include_archived) params.push('includeArchived=true');
    if (summary_only) params.push('summaryOnly=true');
    if (page) params.push(`page=${encodeURIComponent(page)}`);

    if (search_by === 'SEARCH_TERM') {
      params.push(`SearchTerm=${encodeURIComponent(value)}`);
    } else if (search_by === 'NAME') {
      const where = `Name=${xeroInput.whereString({ value })}`;
      params.push(`where=${encodeURIComponent(where)}`);
    } else if (search_by === 'ACCOUNT_NUMBER') {
      const where = `AccountNumber=${xeroInput.whereString({ value })}`;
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


