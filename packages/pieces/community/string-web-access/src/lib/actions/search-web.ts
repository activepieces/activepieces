import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { stringWebAccessAuth } from '../auth';
import { stringWebAccessClient } from '../common/client';

export const searchWeb = createAction({
  auth: stringWebAccessAuth,
  name: 'search_web',
  classification: 'SEARCH',
  displayName: 'Search Web',
  description: 'Search the web and return the ranked results with their title, URL and snippet.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs a web search on Google, DuckDuckGo or Brave and returns one row per ranked result with position, title, URL, displayed URL, source and snippet. Pick this to find pages for a question; follow it with Fetch URL to read a result. Number of Results pages through Google up to 300 results. Safe to retry.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'What to search for.',
      required: true,
    }),
    engine: Property.StaticDropdown<SearchEngine, true>({
      displayName: 'Engine',
      required: true,
      defaultValue: 'google',
      options: {
        disabled: false,
        options: [
          { label: 'Google', value: 'google' },
          { label: 'DuckDuckGo', value: 'duckduckgo' },
          { label: 'Brave', value: 'brave' },
        ],
      },
    }),
    country: Property.ShortText({
      displayName: 'Country',
      description: 'Two-letter country code, such as `US` or `GB`, to get the results people in that country see. Defaults to `US`.',
      required: false,
    }),
    language: Property.ShortText({
      displayName: 'Language',
      description: 'Language of the results, such as `en` or `pt-br`.',
      required: false,
    }),
    searchCount: Property.Number({
      displayName: 'Number of Results',
      description: 'How many results to return, from 1 to 300. Leave empty for the first page, about ten results.',
      required: false,
    }),
  },
  async run(context) {
    const { propsValue } = context;
    const searchCount = propsValue.searchCount;
    if (searchCount !== undefined && searchCount !== null && (!Number.isInteger(searchCount) || searchCount < 1 || searchCount > 300)) {
      throw new Error('Number of Results must be a whole number from 1 to 300.');
    }
    const response = await stringWebAccessClient.request<unknown>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/search',
      operation: 'search',
      body: {
        query: propsValue.query,
        engine: propsValue.engine,
        ...(propsValue.country ? { country: propsValue.country.trim() } : {}),
        ...(propsValue.language ? { language: propsValue.language.trim() } : {}),
        ...(searchCount ? { searchCount } : {}),
      },
    });
    return toResultRows({ body: response.body });
  },
});

function toResultRows({ body }: { body: unknown }): SearchResultRow[] {
  const results = stringWebAccessClient.isRecord(body) ? body['results'] : undefined;
  if (!Array.isArray(results)) {
    return [];
  }
  return results.filter(stringWebAccessClient.isRecord).map((result) => ({
    position: stringWebAccessClient.readNumber({ record: result, key: 'position' }),
    title: stringWebAccessClient.readString({ record: result, key: 'title' }),
    url: stringWebAccessClient.readString({ record: result, key: 'url' }),
    display_url: stringWebAccessClient.readString({ record: result, key: 'displayUrl' }),
    source: stringWebAccessClient.readString({ record: result, key: 'source' }),
    snippet: stringWebAccessClient.readString({ record: result, key: 'snippet' }),
  }));
}

type SearchEngine = 'google' | 'duckduckgo' | 'brave';

type SearchResultRow = {
  position: number | null;
  title: string | null;
  url: string | null;
  display_url: string | null;
  source: string | null;
  snippet: string | null;
};
