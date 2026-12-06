import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import {
  chargebeeRequest,
  isRecord,
  optionalTrimmed,
  parseListResponse,
  pickRecord,
  resolveLimit,
} from '../common/client';
import { listSubscriptionsSchema } from '../common/output-schemas';

export const listSubscriptions = createAction({
  name: 'list_subscriptions',
  classification: 'SEARCH',
  auth: chargebeeAuth,
  displayName: 'List Subscriptions',
  description:
    'Find Chargebee subscriptions by customer, status or item price, one page at a time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Search Chargebee subscriptions, optionally filtered by exact customer ID, status, and one or more item price IDs (comma-separated). Each item holds subscription and customer. Use to find the subscription ID to get, cancel or reactivate. Returns one page of up to Limit results (1-100, default 25) plus next_offset; pass next_offset back as Offset for the next page, and stop when it is null. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: listSubscriptionsSchema,
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Future', value: 'future' },
          { label: 'In Trial', value: 'in_trial' },
          { label: 'Active', value: 'active' },
          { label: 'Non Renewing', value: 'non_renewing' },
          { label: 'Paused', value: 'paused' },
          { label: 'Cancelled', value: 'cancelled' },
          { label: 'Transferred', value: 'transferred' },
        ],
      },
    }),
    item_price_ids: Property.ShortText({
      displayName: 'Item Price IDs',
      description:
        'One or more item price IDs, separated by commas. Matches subscriptions that include any of them.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of subscriptions per page (1-100). Defaults to 25.',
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
    const { customer_id, status, item_price_ids, limit, offset } =
      context.propsValue;
    const operation = 'list subscriptions';
    const itemPriceIds = (optionalTrimmed(item_price_ids) ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0);
    const response = await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: '/subscriptions',
      operation,
      query: {
        limit: resolveLimit(limit),
        offset: optionalTrimmed(offset),
        'customer_id[is]': optionalTrimmed(customer_id),
        'status[is]': optionalTrimmed(status),
        'item_price_id[in]':
          itemPriceIds.length > 0 ? JSON.stringify(itemPriceIds) : undefined,
      },
    });
    return parseListResponse({
      body: response,
      operation,
      mapEntry: (entry) => {
        const subscription = pickRecord({ entry, key: 'subscription' });
        if (!subscription) {
          return undefined;
        }
        const customer = entry['customer'];
        return {
          subscription,
          customer: isRecord(customer) ? customer : null,
        };
      },
    });
  },
});
