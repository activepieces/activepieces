import { createAction, Property } from '@activepieces/pieces-framework';
import { brightDataAuth } from '../auth';
import { brightDataProps } from '../common/props';
import { brightDataSearch, SearchEngine } from '../common/search';
import { searchWebOutputSchema } from '../output-schemas';

export const searchWebAction = createAction({
  auth: brightDataAuth,
  name: 'search_web',
  classification: 'SEARCH',
  displayName: 'Search the Web',
  description: 'Search Google or Bing and get the results as a list.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs a live Google or Bing search and returns the first page of organic results: title, URL and description. Use it to find pages when you do not have a URL, then read the best ones with Read Web Page. For structured data from a known site such as Amazon or LinkedIn, use Find Scrapers. Safe to retry; each call uses one Bright Data request.',
    idempotent: true,
  },
  outputSchema: searchWebOutputSchema,
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'Operators such as site:example.com and "exact phrase" work.',
      required: true,
    }),
    engine: Property.StaticDropdown<SearchEngine>({
      displayName: 'Search Engine',
      description: 'Automatic uses Google, and Bing if Google does not answer.',
      required: true,
      defaultValue: 'auto',
      options: {
        options: [
          { label: 'Automatic', value: 'auto' },
          { label: 'Google', value: 'google' },
          { label: 'Bing', value: 'bing' },
        ],
      },
    }),
    max_results: Property.Number({
      displayName: 'Max Results',
      description: 'The most results to return, from 1 to 10.',
      required: false,
      defaultValue: 10,
      display: 'stepper',
      min: 1,
      max: 10,
    }),
    country: brightDataProps.country({ description: 'Two-letter country to search from, such as us or de.' }),
    zone: brightDataProps.zone({ product: 'serp' }),
  },
  async run({ auth, propsValue }) {
    const query = propsValue.query.trim();
    if (!query) {
      throw new Error('The query is empty. Enter something to search for.');
    }
    return brightDataSearch.searchWeb({
      apiKey: auth.secret_text,
      query,
      engine: propsValue.engine ?? 'auto',
      country: brightDataProps.normalizeCountry(propsValue.country),
      zone: propsValue.zone,
      maxResults: propsValue.max_results ?? 10,
    });
  },
});
