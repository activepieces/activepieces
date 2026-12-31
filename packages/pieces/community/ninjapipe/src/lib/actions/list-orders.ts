import { createAction } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const listOrders = createAction({
  auth: ninjapipeAuth,
  name: 'list_orders',
  classification: 'SEARCH',
  displayName: 'List Orders',
  description: 'Lists orders one page at a time, or all pages with Return All.',
  audience: 'both',
  aiMetadata: {
    description: 'List NinjaPipe orders, filtered by search text or status. Returns one page (limit 1-100, use nextPage to continue) or every page with Return All (capped at 5,000; hasMore tells when the cap cut it short). Read-only.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.orderList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'statusFilter'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['sortBy', 'sortOrder', 'returnAll', 'limit'] },
  ],
  props: {
    search: ninjapipeProps.search(),
    statusFilter: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Pending', 'Processing', 'Shipped', 'Delivered', 'Completed', 'Cancelled'], description: 'Only orders with this status.' }),
    sortBy: ninjapipeProps.sortBy({ fields: { created_at: 'Date Created', updated_at: 'Date Updated', order_date: 'Order Date', total_amount: 'Total Amount' } }),
    sortOrder: ninjapipeProps.sortOrder(),
    returnAll: ninjapipeProps.returnAll(),
    limit: ninjapipeProps.limit(),
    page: ninjapipeProps.page(),
  },
  async run(context) {
    const p = context.propsValue;
    return ninjapipeClient.runList({
      auth: ninjapipeClient.readAuth(context.auth),
      path: '/orders',
      query: { search: p.search, status: p.statusFilter, sort_by: p.sortBy, sort_order: p.sortOrder },
      operation: 'list orders',
      returnAll: p.returnAll,
      page: p.page,
      limit: p.limit,
    });
  },
});
