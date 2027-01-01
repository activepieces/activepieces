import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const listBudgets = createAction({
  auth: ninjapipeAuth,
  name: 'list_budgets',
  classification: 'SEARCH',
  displayName: 'List Budgets',
  description: 'Lists budgets one page at a time, or all pages with Return All.',
  audience: 'both',
  aiMetadata: {
    description: 'List NinjaPipe budgets with allocated, spent and remaining amounts, filtered by search text or status. Returns one page (limit 1-100, use nextPage to continue) or every page with Return All (capped at 5,000; hasMore tells when the cap cut it short). Read-only.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.budgetList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'statusFilter'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['sortBy', 'sortOrder', 'returnAll', 'limit'] },
  ],
  props: {
    search: ninjapipeProps.search(),
    statusFilter: Property.ShortText({ displayName: 'Status', required: false, description: 'Only budgets with this status.', placeholder: 'Active' }),
    sortBy: ninjapipeProps.sortBy({ fields: { created_at: 'Date Created', updated_at: 'Date Updated', name: 'Name' } }),
    sortOrder: ninjapipeProps.sortOrder(),
    returnAll: ninjapipeProps.returnAll(),
    limit: ninjapipeProps.limit(),
    page: ninjapipeProps.page(),
  },
  async run(context) {
    const p = context.propsValue;
    return ninjapipeClient.runList({
      auth: ninjapipeClient.readAuth(context.auth),
      path: '/budgets',
      query: { search: p.search, status: p.statusFilter, sort_by: p.sortBy, sort_order: p.sortOrder },
      operation: 'list budgets',
      returnAll: p.returnAll,
      page: p.page,
      limit: p.limit,
    });
  },
});
