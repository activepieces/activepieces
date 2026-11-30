import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { verdoAuth } from '../auth';
import { verdoRequest } from '../common/client';

export const searchDecisions = createAction({
  auth: verdoAuth,
  name: 'search_decisions',
  displayName: 'Search Decisions',
  description: 'Find decisions by title, status, or tags.',
  props: {
    query: Property.ShortText({
      displayName: 'Search Text',
      description: 'Words from the decision title.',
      required: false,
    }),
    status: Property.StaticMultiSelectDropdown({
      displayName: 'Status',
      description: 'Only decisions in these statuses.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Draft', value: 'draft' },
          { label: 'Active', value: 'active' },
          { label: 'Decided', value: 'decided' },
          { label: 'Implemented', value: 'implemented' },
          { label: 'Stalled', value: 'stalled' },
          { label: 'Superseded', value: 'superseded' },
          { label: 'Reversed', value: 'reversed' },
          { label: 'Cancelled', value: 'cancelled' },
          { label: 'Rejected', value: 'rejected' },
        ],
      },
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Filter by tags (overlap match).',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const params: Record<string, string> = {};
    if (propsValue.query) params.q = propsValue.query;
    if (propsValue.status && (propsValue.status as string[]).length > 0) {
      params.status = (propsValue.status as string[]).join(',');
    }
    if (propsValue.tags && (propsValue.tags as string[]).length > 0) {
      params.tags = (propsValue.tags as string[]).join(',');
    }

    return verdoRequest({
      auth: auth as string,
      method: HttpMethod.GET,
      path: '/zapier/decisions/search',
      queryParams: params,
    });
  },
});
