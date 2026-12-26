import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const listContacts = createAction({
  auth: ninjapipeAuth,
  name: 'list_contacts',
  classification: 'SEARCH',
  displayName: 'List Contacts',
  description: 'Lists contacts, with optional search, status, owner and assignee filters.',
  audience: 'human',
  aiMetadata: {
    description: 'List NinjaPipe contacts one page at a time, or every page with Return All (capped at 5,000), filtered by search text, status, owner or assignee. Read-only.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.contactList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'statusFilter', 'ownerFilter', 'assignedTo'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['sortBy', 'sortOrder', 'returnAll', 'limit'] },
  ],
  props: {
    search: ninjapipeProps.search(),
    statusFilter: Property.ShortText({ displayName: 'Status', description: 'Only contacts with this status.', placeholder: 'Active', required: false }),
    ownerFilter: ninjapipeProps.member({ displayName: 'Owner', description: 'Only contacts owned by this member.' }),
    assignedTo: ninjapipeProps.member({ displayName: 'Assigned To', description: 'Only contacts assigned to this member.' }),
    sortBy: ninjapipeProps.sortBy({ fields: { created_at: 'Date Created', updated_at: 'Date Updated', first_name: 'First Name', last_name: 'Last Name', email: 'Email', status: 'Status' } }),
    sortOrder: ninjapipeProps.sortOrder(),
    returnAll: ninjapipeProps.returnAll(),
    limit: ninjapipeProps.limit(),
    page: ninjapipeProps.page(),
  },
  async run(context) {
    const p = context.propsValue;
    return ninjapipeClient.runList({
      auth: ninjapipeClient.readAuth(context.auth),
      path: '/contacts',
      query: { search: p.search, status: p.statusFilter, owner_id: p.ownerFilter, assigned_to: p.assignedTo, sort_by: p.sortBy, sort_order: p.sortOrder },
      operation: 'list contacts',
      returnAll: p.returnAll,
      page: p.page,
      limit: p.limit,
    });
  },
});
