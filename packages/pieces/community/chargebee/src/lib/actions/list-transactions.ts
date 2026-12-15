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
import { listTransactionsSchema } from '../common/output-schemas';

export const listTransactions = createAction({
  name: 'list_transactions',
  classification: 'SEARCH',
  auth: chargebeeAuth,
  displayName: 'List Transactions',
  description: 'Find Chargebee transactions by customer, subscription or status, newest first.',
  audience: 'both',
  aiMetadata: {
    description:
      'Search Chargebee transactions (payments, refunds, authorizations), newest first, optionally filtered by exact customer ID, subscription ID and status. Amounts are in minor currency units (e.g. cents). Returns one page of up to Limit transactions (1-100, default 25) plus next_offset; pass next_offset back as Offset for the next page, and stop when it is null. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: listTransactionsSchema,
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      required: false,
    }),
    subscription_id: Property.ShortText({
      displayName: 'Subscription ID',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Success', value: 'success' },
          { label: 'Failure', value: 'failure' },
          { label: 'In Progress', value: 'in_progress' },
          { label: 'Voided', value: 'voided' },
          { label: 'Timeout', value: 'timeout' },
          { label: 'Needs Attention', value: 'needs_attention' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of transactions per page (1-100). Defaults to 25.',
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
    const { customer_id, subscription_id, status, limit, offset } = context.propsValue;
    const operation = 'list transactions';
    const response = await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: '/transactions',
      operation,
      query: {
        limit: resolveLimit(limit),
        offset: optionalTrimmed(offset),
        'customer_id[is]': optionalTrimmed(customer_id),
        'subscription_id[is]': optionalTrimmed(subscription_id),
        'status[is]': optionalTrimmed(status),
        'sort_by[desc]': 'date',
      },
    });
    return parseListResponse({
      body: response,
      operation,
      mapEntry: (entry) => pickRecord({ entry, key: 'transaction' }),
    });
  },
});
