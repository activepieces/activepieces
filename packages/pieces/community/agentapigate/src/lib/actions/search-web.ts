import { createAction, Property } from '@activepieces/pieces-framework';
import { agentapigateAuth } from '../common/auth';
import { agentapigateGet } from '../common/client';

export const searchWebAction = createAction({
  auth: agentapigateAuth,
  name: 'search_web',
  displayName: 'Search Web',
  description: 'Search real-time Google Web SERP results with LLM-ready output compression.',
  props: {
    query: Property.ShortText({
      displayName: 'Search Query',
      description: 'Keywords or operators to search on Google Web.',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Max organic results to return (1-30).',
      required: false,
      defaultValue: 10,
    }),
    gl: Property.ShortText({
      displayName: 'Country Code',
      description: 'Two-letter country code (e.g. us, gb, de, jp).',
      required: false,
      defaultValue: 'us',
    }),
    hl: Property.ShortText({
      displayName: 'Language Code',
      description: 'Language code (e.g. en, es, de).',
      required: false,
      defaultValue: 'en',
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
      path: '/v1/search/google/web',
      queryParams: {
        q: context.propsValue.query,
        limit: context.propsValue.limit ?? 10,
        gl: context.propsValue.gl ?? 'us',
        hl: context.propsValue.hl ?? 'en',
        format: context.propsValue.format ?? 'compact',
      },
    });
  },
});
