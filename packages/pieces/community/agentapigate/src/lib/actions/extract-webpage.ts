import { createAction, Property } from '@activepieces/pieces-framework';
import { agentapigateAuth } from '../common/auth';
import { agentapigateGet } from '../common/client';

export const extractWebpageAction = createAction({
  auth: agentapigateAuth,
  name: 'extract_webpage',
  displayName: 'Extract Webpage Markdown',
  description: 'Convert any public webpage URL or PDF document into clean LLM-ready Markdown.',
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'Public webpage (https://...) or PDF URL to extract.',
      required: true,
    }),
    includeLinks: Property.Checkbox({
      displayName: 'Include Outbound Links',
      description: 'Include extracted outbound hyperlinks array.',
      required: false,
      defaultValue: true,
    }),
    format: Property.StaticDropdown({
      displayName: 'Response Format',
      description: 'Token-optimized output format.',
      required: false,
      defaultValue: 'md',
      options: {
        disabled: false,
        options: [
          { label: 'LLM Markdown (-85% tokens)', value: 'md' },
          { label: 'Compact JSON (-75% tokens)', value: 'compact' },
          { label: 'Canonical JSON', value: 'json' },
        ],
      },
    }),
  },
  async run(context) {
    return agentapigateGet({
      apiKey: context.auth,
      path: '/v1/web/extract/markdown',
      queryParams: {
        url: context.propsValue.url,
        include_links: context.propsValue.includeLinks ?? true,
        format: context.propsValue.format ?? 'md',
      },
    });
  },
});
