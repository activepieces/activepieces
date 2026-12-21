import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const searchCompanies = createAction({
  auth: villageAuth,
  name: 'search_companies',
  classification: 'SEARCH',
  displayName: 'Search Companies',
  description:
    'Search for companies using natural language (in the "prompt" field) or structured filters (not both). Returns matching companies with relevance and connection-strength scores; supports cursor-based pagination. Costs 2 Village credits per 10 results.',
  audience: 'human',
  aiMetadata: {
    description:
      'Read-only discovery search for companies by a natural-language prompt or structured firmographic filters (exactly one; Village rejects both together); scope restricts to your network or searches globally. Use when you do not already have a domain or URL — for a known company use Enrich Company. Cursor-paginated. Costs 2 Village credits per 10 results, so each retry is charged again.',
    idempotent: true,
  },
  outputSchema: villageSchemas.searchCompanies,
  props: {
    prompt: Property.LongText({
      displayName: 'Prompt',
      description:
        'Natural language search query, e.g. "Find B2B SaaS companies with 50-200 employees in California". Leave empty if you use Filters: Village rejects a prompt and filters together.',
      required: false,
    }),
    filters: Property.Json({
      displayName: 'Filters',
      description:
        'Structured filters. Supported keys: name, domain, linkedinUrl, linkedinId, industry, companySize, companyType, country, city, foundedAfter, foundedBefore, keywords. Leave empty if you use Prompt: Village rejects a prompt and filters together.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of results per page (default 25, max 100)',
      required: false,
    }),
    mode: Property.StaticDropdown({
      displayName: 'Mode',
      description:
        'Search mode for prompt searches: auto (let system decide), lookup (direct match), simple (LLM-powered), or complex (thinking + high-reasoning SQL generation).',
      required: false,
      options: {
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Lookup', value: 'lookup' },
          { label: 'Simple', value: 'simple' },
          { label: 'Complex', value: 'complex' },
        ],
      },
    }),
    scope: Property.StaticDropdown({
      displayName: 'Scope',
      description: 'Search scope: network (connections first) or global (all companies).',
      required: false,
      options: {
        options: [
          { label: 'Network', value: 'network' },
          { label: 'Global', value: 'global' },
        ],
      },
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: 'Pagination cursor (encoded string) from a previous response.',
      required: false,
    }),
    network_filters: Property.Json({
      displayName: 'Network Filters',
      description: 'Network path and relationship filters.',
      required: false,
    }),
    include_counts: Property.StaticDropdown({
      displayName: 'Include Counts',
      description:
        'Inline count scope to compute on the first page only. Ignored when cursor is provided and adds latency.',
      required: false,
      options: {
        options: [
          { label: 'Global', value: 'global' },
          { label: 'Network', value: 'network' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
  },
  async run(context) {
    const {
      prompt,
      filters,
      limit,
      mode,
      scope,
      cursor,
      network_filters,
      include_counts,
    } = context.propsValue;

    if (!prompt && !filters) {
      throw new Error('Either prompt or filters must be provided.');
    }
    if (prompt && filters) {
      throw new Error('Village accepts either a prompt or filters, not both. Clear one of them.');
    }

    const body: Record<string, unknown> = {};
    if (prompt !== undefined) body['prompt'] = prompt;
    if (filters !== undefined) body['filters'] = filters;
    if (limit !== undefined) body['limit'] = limit;
    if (mode !== undefined) body['mode'] = mode;
    if (scope !== undefined) body['scope'] = scope;
    if (cursor !== undefined) body['cursor'] = cursor;
    if (network_filters !== undefined) body['network_filters'] = network_filters;
    if (include_counts !== undefined) body['include_counts'] = include_counts;

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/search`,
      body,
    });
    return response;
  },
});
