import { createAction, Property } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { pagingProps } from '../common/props';
import { bigCommerceApiService } from '../common/requests';
import { orderListOutputSchema } from '../common/schemas';
import { parseOrderDate, validatePaging } from '../common/shared-runs';

export const listOrders = createAction({
  auth: bigcommerceAuth,
  name: 'listOrders',
  classification: 'SEARCH',
  displayName: 'List Orders',
  description: 'Lists orders, optionally filtered by customer, status and creation date. Oldest order IDs come first, up to 250 per page.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists orders from a BigCommerce store as an array. Optionally filter by customer_id, status_id (get ids from List Order Statuses) and an ISO 8601 created-date range. Orders come sorted by id, lowest first, so use min_date_created to get recent ones. A created-before date without a time includes that whole day (UTC). Returns one page: limit (1-250, default 50) and page (from 1) control paging; request the next page while a page comes back full. Returns [] when nothing matches. Read-only.',
    idempotent: true,
  },
  outputSchema: orderListOutputSchema,
  props: {
    customer_id: Property.Number({
      displayName: 'Customer ID',
      description: 'Filter by customer ID',
      required: false,
    }),
    status_id: Property.Number({
      displayName: 'Status ID',
      description: 'Filter by status ID. Use List Order Statuses to find the IDs.',
      required: false,
    }),
    min_date_created: Property.ShortText({
      displayName: 'Created On or After',
      description: 'ISO 8601 date or date-time in UTC, for example 2026-01-31',
      required: false,
    }),
    max_date_created: Property.ShortText({
      displayName: 'Created On or Before',
      description: 'ISO 8601 date or date-time in UTC. A date alone includes that whole day.',
      required: false,
    }),
    ...pagingProps,
  },
  async run(context) {
    const { customer_id, status_id, min_date_created, max_date_created, limit, page } = context.propsValue;
    const paging = validatePaging({ limit, page });
    const minDate = parseOrderDate({ value: min_date_created, field: 'Created On or After', endOfDay: false });
    const maxDate = parseOrderDate({ value: max_date_created, field: 'Created On or Before', endOfDay: true });

    return await bigCommerceApiService.fetchOrders({
      auth: context.auth.props,
      query: {
        customer_id,
        status_id,
        min_date_created: minDate,
        max_date_created: maxDate,
        ...paging,
      },
    });
  },
});
