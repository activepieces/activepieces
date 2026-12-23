import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const listProjects = createAction({
  auth: ninjapipeAuth,
  name: 'list_projects',
  classification: 'SEARCH',
  displayName: 'List Projects',
  description: 'Lists projects one page at a time, or all pages with Return All.',
  audience: 'human',
  aiMetadata: {
    description: 'List NinjaPipe projects, filtered by search text or status. Returns one page (limit 1-100, use nextPage to continue) or every page with Return All (capped at 5,000; hasMore tells when the cap cut it short). Read-only.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.projectList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'statusFilter'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['sortBy', 'sortOrder', 'returnAll', 'limit'] },
  ],
  props: {
    search: ninjapipeProps.search(),
    statusFilter: Property.ShortText({ displayName: 'Status', required: false, description: 'Only projects with this status.', placeholder: 'Planning' }),
    sortBy: ninjapipeProps.sortBy({ fields: { created_at: 'Date Created', updated_at: 'Date Updated', name: 'Name', due_date: 'Due Date' } }),
    sortOrder: ninjapipeProps.sortOrder(),
    returnAll: ninjapipeProps.returnAll(),
    limit: ninjapipeProps.limit(),
    page: ninjapipeProps.page(),
  },
  async run(context) {
    const p = context.propsValue;
    return ninjapipeClient.runList({
      auth: ninjapipeClient.readAuth(context.auth),
      path: '/projects',
      query: { search: p.search, status: p.statusFilter, sort_by: p.sortBy, sort_order: p.sortOrder },
      operation: 'list projects',
      returnAll: p.returnAll,
      page: p.page,
      limit: p.limit,
    });
  },
});
