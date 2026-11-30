import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { settleTeamsAuth } from '../auth';
import { settleRequest } from '../common/client';

export const searchDecisions = createAction({
  auth: settleTeamsAuth,
  name: 'search_decisions',
  displayName: 'Search Decisions',
  description: 'Find sign-off requests by text, status, or tags.',
  props: {
    query: Property.ShortText({
      displayName: 'Search Text',
      description: 'Words from the question or short code.',
      required: false,
    }),
    status: Property.StaticMultiSelectDropdown({
      displayName: 'Status',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Open', value: 'open' },
          { label: 'Settled', value: 'settled' },
          { label: 'Escalated', value: 'escalated' },
        ],
      },
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Filter by tags.',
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

    return settleRequest({
      auth: auth as string,
      method: HttpMethod.GET,
      path: '/v1/decisions',
      queryParams: params,
    });
  },
});
