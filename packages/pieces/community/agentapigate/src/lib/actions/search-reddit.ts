import { createAction, Property } from '@activepieces/pieces-framework';
import { agentapigateAuth } from '../common/auth';
import { agentapigateGet } from '../common/client';

export const searchRedditAction = createAction({
  auth: agentapigateAuth,
  name: 'search_reddit',
  displayName: 'Search Reddit Posts',
  description: 'Search global Reddit discussions by keyword and sort mode.',
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'Keyword query across Reddit posts.',
      required: true,
    }),
    sort: Property.StaticDropdown({
      displayName: 'Sort',
      description: 'Sort order for Reddit posts.',
      required: false,
      defaultValue: 'relevance',
      options: {
        disabled: false,
        options: [
          { label: 'Relevance', value: 'relevance' },
          { label: 'New', value: 'new' },
          { label: 'Top', value: 'top' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Max Reddit posts to return (1-50).',
      required: false,
      defaultValue: 10,
    }),
    format: Property.StaticDropdown({
      displayName: 'Response Format',
      description: 'Token-optimized output format.',
      required: false,
      defaultValue: 'compact',
      options: {
        disabled: false,
        options: [
          { label: 'Compact JSON (-75% tokens)', value: 'compact' },
          { label: 'Canonical JSON', value: 'json' },
          { label: 'LLM Markdown (-85% tokens)', value: 'md' },
        ],
      },
    }),
  },
  async run(context) {
    return agentapigateGet({
      apiKey: context.auth,
      path: '/v1/reddit/search/posts',
      queryParams: {
        query: context.propsValue.query,
        sort: context.propsValue.sort ?? 'relevance',
        limit: context.propsValue.limit ?? 10,
        format: context.propsValue.format ?? 'compact',
      },
    });
  },
});
