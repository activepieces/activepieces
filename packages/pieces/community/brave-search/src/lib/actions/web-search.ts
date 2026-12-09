import { createAction, Property } from '@activepieces/pieces-framework';
import { braveSearchAuth } from '../auth';
import { braveApi } from '../common/client';
import { SAFESEARCH_VALUES, braveProps } from '../common/props';

export const braveWebSearchAction = createAction({
  auth: braveSearchAuth,
  name: 'web_search',
  classification: 'SEARCH',
  displayName: 'Web Search',
  description: 'Search the web using Brave Search and get the full Brave response (web, news, videos and more).',
  audience: 'human',
  outputSchema: {
    fields: [
      { key: 'type', label: 'Response Type' },
      {
        key: 'query',
        label: 'Query',
        children: [
          { key: 'original', label: 'Original Query' },
          { key: 'altered', label: 'Spell-Corrected Query' },
          { key: 'more_results_available', label: 'More Results Available', format: 'boolean' },
          { key: 'spellcheck_off', label: 'Spellcheck Off', format: 'boolean' },
          { key: 'show_strict_warning', label: 'Strict Warning Shown', format: 'boolean' },
          { key: 'is_navigational', label: 'Navigational Query', format: 'boolean' },
          { key: 'is_news_breaking', label: 'Breaking News Query', format: 'boolean' },
          { key: 'bad_results', label: 'Bad Results', format: 'boolean' },
          { key: 'should_fallback', label: 'Should Fallback', format: 'boolean' },
          { key: 'country', label: 'Country' },
          { key: 'header_country', label: 'Header Country' },
          { key: 'city', label: 'City' },
          { key: 'state', label: 'State' },
          { key: 'postal_code', label: 'Postal Code' },
        ],
      },
      {
        key: 'web',
        label: 'Web',
        children: [
          { key: 'type', label: 'Type' },
          { key: 'family_friendly', label: 'Family Friendly', format: 'boolean' },
          {
            key: 'results',
            label: 'Web Results',
            labelKey: 'title',
            listItems: [
              { key: 'title', label: 'Title' },
              { key: 'url', label: 'URL', format: 'url' },
              { key: 'description', label: 'Description' },
              { key: 'age', label: 'Age' },
              { key: 'page_age', label: 'Page Date', format: 'datetime' },
              { key: 'language', label: 'Language' },
              { key: 'extra_snippets', label: 'Extra Snippets' },
              { key: 'type', label: 'Type' },
              { key: 'subtype', label: 'Subtype' },
              { key: 'family_friendly', label: 'Family Friendly', format: 'boolean' },
              { key: 'is_live', label: 'Is Live', format: 'boolean' },
              { key: 'is_source_local', label: 'Local Source', format: 'boolean' },
              { key: 'is_source_both', label: 'Local and Web Source', format: 'boolean' },
              { key: 'meta_url', label: 'URL Details' },
              { key: 'thumbnail', label: 'Thumbnail' },
              { key: 'profile', label: 'Site Profile' },
            ],
          },
        ],
      },
      { key: 'news', label: 'News', description: 'News results mixed into the web search, when Brave returns them.' },
      { key: 'videos', label: 'Videos', description: 'Video results mixed into the web search, when Brave returns them.' },
      { key: 'mixed', label: 'Mixed Ranking', description: 'How Brave ranked the different result types.' },
    ],
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'The search query (at most 400 characters and 50 words).',
      placeholder: 'e.g. best open-source automation tools',
      required: true,
    }),
    count: Property.Number({
      displayName: 'Number of Results',
      description: 'How many results to return (1-20). Values outside the range are rounded to the nearest allowed number. Brave may return fewer.',
      required: false,
      defaultValue: 10,
      display: 'stepper',
      min: 1,
      max: 20,
      step: 1,
    }),
    offset: braveProps.offset(),
    country: braveProps.country(),
    search_lang: braveProps.searchLanguage(),
    safesearch: braveProps.safesearch({ defaultValue: 'moderate' }),
    freshness: braveProps.freshness(),
    freshness_range: braveProps.freshnessRange(),
    extra_snippets: braveProps.extraSnippets(),
  },
  async run(context) {
    const { query, count, offset, country, search_lang, safesearch, freshness, freshness_range, extra_snippets } = context.propsValue;
    const params = braveApi.buildQuery({
      q: braveApi.validateQuery({ query, maxChars: 400, maxWords: 50 }),
      count: braveApi.clampInteger({ value: count, min: 1, max: 20 }),
      offset: braveApi.resolveInteger({ value: offset, label: 'Page Offset', min: 0, max: 9 }),
      country,
      search_lang,
      safesearch: braveApi.resolveChoice({ value: safesearch, allowed: SAFESEARCH_VALUES, label: 'Safe Search' }),
      freshness: braveApi.resolveFreshness({ preset: freshness, customRange: freshness_range }),
      extra_snippets: extra_snippets ? true : undefined,
    });
    return braveApi.get<unknown>({
      apiKey: context.auth.secret_text,
      path: '/web/search',
      query: params,
      operation: 'web search',
    });
  },
});
