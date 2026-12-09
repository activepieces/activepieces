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

export const xeroFindItem = createAction({
  auth: xeroAuth,
  name: 'xero_find_item',
  classification: 'READ',
  displayName: 'Find Item',
  description: 'Finds an item by name or code.',
  audience: 'both',
  aiMetadata: {
    description:
      'Look up a Xero item by exact code or exact name, with optional ordering. Read-only and idempotent; use it to confirm an item exists or resolve its details before referencing it on a line item or creating a duplicate. Both search modes require an exact match.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.itemEnvelope,
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['tenant_id', 'search_by', 'value', 'order'],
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
          { label: 'Code', value: 'CODE', description: 'Exact match', icon: 'tag' },
          { label: 'Name', value: 'NAME', description: 'Exact match', icon: 'text' },
        ],
      },
      defaultValue: 'CODE',
    }),
    value: Property.ShortText({
      displayName: 'Value',
      description: "The item's exact code or name.",
      placeholder: 'WIDGET-01',
      required: true,
    }),
    order: Property.ShortText({
      displayName: 'Sort By',
      description: 'A field name, optionally with DESC.',
      placeholder: 'Name DESC',
      required: false,
    }),
  },
  async run(context) {
    const { tenant_id, search_by, value, order } = context.propsValue as any;

    const baseUrl = 'https://api.xero.com/api.xro/2.0/Items';
    const whereField = search_by === 'CODE' ? 'Code' : 'Name';
    const where = `${whereField}=${xeroInput.whereString({ value: String(value) })}`;

    const params: string[] = [`where=${encodeURIComponent(where)}`];
    if (order) params.push(`order=${encodeURIComponent(order)}`);
    const url = `${baseUrl}?${params.join('&')}`;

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


