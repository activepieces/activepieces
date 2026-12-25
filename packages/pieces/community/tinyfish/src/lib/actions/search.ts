import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { tinyfishAuth } from '../auth';
import { TINYFISH_SEARCH_URL, cleanList, tinyfishClient } from '../common/client';

export const searchAction = createAction({
  auth: tinyfishAuth,
  name: 'search',
  classification: 'SEARCH',
  displayName: 'Search the Web',
  description:
    'Search the live web, news or research papers. Returns ranked results with titles, URLs and snippets.',
  audience: 'both',
  aiMetadata: {
    description:
      "Run a web search through TinyFish Search and return up to 10 ranked results (title, URL, snippet, site name, and date when known) for a keyword query. Use it to find fresh web pages, news articles or academic papers; optionally restrict or exclude domains, filter by country and language, bound results by a recency window or calendar dates, and page through results. Pair it with Fetch Page Content to read the pages it returns. Read-only and idempotent: re-running the same query has no side effect, though live web results may vary over time.",
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Query',
      description: 'The search query (max 2000 characters).',
      required: true,
    }),
    purpose: Property.LongText({
      displayName: 'Purpose',
      description:
        'Optional short statement of why you are searching. Used to rank results against your underlying goal.',
      required: false,
    }),
    domain_type: Property.StaticDropdown({
      displayName: 'Search Type',
      description: 'Web pages (default), news articles, or research papers.',
      required: false,
      defaultValue: 'web',
      options: {
        options: [
          { label: 'Web', value: 'web' },
          { label: 'News', value: 'news' },
          { label: 'Research Papers', value: 'research_paper' },
        ],
      },
    }),
    include_domains: Property.Array({
      displayName: 'Include Domains',
      description: 'Only return results from these domains (e.g. github.com, arxiv.org).',
      required: false,
    }),
    exclude_domains: Property.Array({
      displayName: 'Exclude Domains',
      description: 'Remove results from these domains (e.g. pinterest.com).',
      required: false,
    }),
    location: Property.ShortText({
      displayName: 'Country',
      description: 'Country code for geo-targeted results, e.g. US, GB, DE.',
      required: false,
    }),
    language: Property.ShortText({
      displayName: 'Language',
      description: 'Language code for results, e.g. en, fr, ja.',
      required: false,
    }),
    recency_minutes: Property.Number({
      displayName: 'Recency (minutes)',
      description:
        'Only return results from the past N minutes (1 to 5,256,000). Cannot be combined with the date bounds.',
      required: false,
    }),
    after_date: Property.ShortText({
      displayName: 'After Date',
      description: 'Only return results after this date (YYYY-MM-DD).',
      required: false,
    }),
    before_date: Property.ShortText({
      displayName: 'Before Date',
      description: 'Only return results before this date (YYYY-MM-DD).',
      required: false,
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Results page, starting at 0 (max 10).',
      required: false,
    }),
  },
  async run(context) {
    const props = context.propsValue;
    const query = props.query?.trim();
    if (!query) {
      throw new Error('A search query is required.');
    }
    const hasRecency = props.recency_minutes !== undefined && props.recency_minutes !== null;
    if (hasRecency && (props.after_date || props.before_date)) {
      throw new Error('Recency cannot be combined with After Date or Before Date.');
    }

    const queryParams: QueryParams = { query };
    if (props.purpose) queryParams['purpose'] = props.purpose;
    if (props.domain_type) queryParams['domain_type'] = props.domain_type;
    const includeDomains = cleanList(props.include_domains as unknown[] | undefined);
    if (includeDomains.length) queryParams['include_domains'] = includeDomains.join(',');
    const excludeDomains = cleanList(props.exclude_domains as unknown[] | undefined);
    if (excludeDomains.length) queryParams['exclude_domains'] = excludeDomains.join(',');
    if (props.location) queryParams['location'] = props.location;
    if (props.language) queryParams['language'] = props.language;
    if (hasRecency) queryParams['recency_minutes'] = String(props.recency_minutes);
    if (props.after_date) queryParams['after_date'] = props.after_date;
    if (props.before_date) queryParams['before_date'] = props.before_date;
    if (props.page !== undefined && props.page !== null) queryParams['page'] = String(props.page);

    return await tinyfishClient.request({
      apiKey: context.auth.secret_text,
      baseUrl: TINYFISH_SEARCH_URL,
      method: HttpMethod.GET,
      path: '/',
      queryParams,
    });
  },
});
