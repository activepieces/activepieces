import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { everyinfraAuth } from '../auth';
import { everyinfraRequest } from '../common/client';

export const webSearch = createAction({
  auth: everyinfraAuth,
  name: 'web_search',
  displayName: 'Run Web Search Tool (17 Tools)',
  description: 'Run any of 17 EveryInfra live web search, news, forum, scholar, URL reader, crawl, or crosscheck tools.',
  props: {
    tool: Property.StaticDropdown({
      displayName: 'Search Tool',
      required: true,
      defaultValue: 'web',
      options: {
        options: [
          'web', 'deep', 'news', 'forum', 'scholar', 'shopping', 'places',
          'semantic', 'read', 'map', 'crawl', 'crosscheck', 'answer', 'media',
          'similar', 'suggest', 'lens',
        ].map((t) => ({ label: t, value: t })),
      },
    }),
    params: Property.Json({
      displayName: 'Parameters (JSON)',
      description: 'e.g. {"q": "AI agents", "num": 10} or {"url": "https://example.com"}',
      required: true,
      defaultValue: { q: '' },
    }),
  },
  async run(context) {
    return everyinfraRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/api/v1/search',
      body: {
        tool: context.propsValue.tool,
        params: context.propsValue.params as Record<string, unknown>,
      },
    });
  },
});
