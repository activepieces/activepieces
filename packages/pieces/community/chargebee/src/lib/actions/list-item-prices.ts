import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import {
  chargebeeRequest,
  optionalTrimmed,
  parseListResponse,
  pickRecord,
  resolveLimit,
} from '../common/client';
import { listItemPricesSchema } from '../common/output-schemas';

export const listItemPrices = createAction({
  name: 'list_item_prices',
  classification: 'SEARCH',
  auth: chargebeeAuth,
  displayName: 'List Item Prices',
  description:
    'List Chargebee item prices (plans, add-ons, charges) to find the Item Price ID for a subscription.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Chargebee item prices from the product catalog, optionally filtered by item type, status (Active when empty, or Any Status for all) and a name prefix. Use to find the item_price_id required by Create Subscription. Prices are in minor currency units (e.g. cents). Returns one page of up to Limit results (1-100, default 25) plus next_offset; pass next_offset back as Offset for the next page, and stop when it is null. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: listItemPricesSchema,
  props: {
    item_type: Property.StaticDropdown({
      displayName: 'Item Type',
      required: false,
      options: {
        options: [
          { label: 'Plan', value: 'plan' },
          { label: 'Add-on', value: 'addon' },
          { label: 'Charge', value: 'charge' },
        ],
      },
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      defaultValue: 'active',
      options: {
        options: [
          { label: 'Active', value: 'active' },
          { label: 'Archived', value: 'archived' },
          { label: 'Any Status', value: 'any' },
        ],
      },
    }),
    name_starts_with: Property.ShortText({
      displayName: 'Name Starts With',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of item prices per page (1-100). Defaults to 25.',
      required: false,
      defaultValue: 25,
    }),
    offset: Property.ShortText({
      displayName: 'Offset',
      description: 'The Next Offset value from a previous page.',
      required: false,
    }),
  },
  async run(context) {
    const { item_type, status, name_starts_with, limit, offset } =
      context.propsValue;
    const operation = 'list item prices';
    const response = await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: '/item_prices',
      operation,
      query: {
        limit: resolveLimit(limit),
        offset: optionalTrimmed(offset),
        'item_type[is]': optionalTrimmed(item_type),
        'status[is]': resolveStatus(status),
        'name[starts_with]': optionalTrimmed(name_starts_with),
      },
    });
    return parseListResponse({
      body: response,
      operation,
      mapEntry: (entry) => pickRecord({ entry, key: 'item_price' }),
    });
  },
});

function resolveStatus(status: string | undefined): string | undefined {
  const value = (optionalTrimmed(status) ?? 'active').toLowerCase();
  return value === 'any' ? undefined : value;
}
