import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const searchCompanies = createAction({
  auth: villageAuth,
  name: 'search_companies',
  classification: 'SEARCH',
  displayName: 'Search Companies',
  description:
    'Find companies with a plain-language prompt, structured filters, or both. Results are scored for relevance and connection.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only discovery search for companies by a natural-language prompt and/or structured firmographic filters (at least one required); scope restricts to your network or searches globally. Use when you do not already have a domain or URL — for a known company use Enrich Company. Cursor-paginated and safe to retry.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'query',
      display: 'section',
      label: 'What to Find',
      icon: 'tag',
      props: ['info', 'prompt', 'filters'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Search Options',
      icon: 'sliders',
      props: ['scope', 'limit'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Describe the companies with a prompt, filters, or both.',
      variant: MarkdownVariant.INFO,
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'What you are looking for, in plain words.',
      placeholder: 'B2B SaaS companies in California with 50–200 employees',
      required: false,
    }),
    filters: Property.Json({
      displayName: 'Filters',
      description: 'Structured filters as JSON, such as industry, country or companySize.',
      required: false,
    }),
    scope: Property.StaticDropdown({
      displayName: 'Scope',
      description: 'Search your network first, or all companies.',
      required: false,
      options: {
        options: [
          { label: 'Network', value: 'network' },
          { label: 'Global', value: 'global' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 100. Empty: 25.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    mode: Property.StaticDropdown({
      displayName: 'Mode',
      description: 'Auto picks for you. Lookup finds exact matches; Complex handles multi-step queries.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Lookup', value: 'lookup' },
          { label: 'Simple', value: 'simple' },
          { label: 'Complex', value: 'complex' },
        ],
      },
    }),
    include_counts: Property.StaticDropdown({
      displayName: 'Include Counts',
      description: 'Also return result counts on the first page; slower.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Global', value: 'global' },
          { label: 'Network', value: 'network' },
          { label: 'All', value: 'all' },
        ],
      },
    }),
    network_filters: Property.Json({
      displayName: 'Network Filters',
      description: 'Network path and relationship filters as JSON.',
      required: false,
      advanced: true,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: "Next-page cursor from the previous run's output.",
      placeholder: 'Leave empty for the first page',
      required: false,
      advanced: true,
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

    const cleanPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    const cleanFilters = hasKeys({ value: filters }) ? filters : undefined;
    const cleanNetworkFilters = hasKeys({ value: network_filters }) ? network_filters : undefined;

    if (!cleanPrompt && cleanFilters === undefined) {
      throw new Error('Enter a prompt, filters, or both.');
    }

    const body: Record<string, unknown> = {};
    if (cleanPrompt) body['prompt'] = cleanPrompt;
    if (cleanFilters !== undefined) body['filters'] = cleanFilters;
    if (limit !== undefined) body['limit'] = limit;
    if (mode !== undefined) body['mode'] = mode;
    if (scope !== undefined) body['scope'] = scope;
    if (cursor) body['cursor'] = cursor;
    if (cleanNetworkFilters !== undefined) body['network_filters'] = cleanNetworkFilters;
    if (include_counts !== undefined) body['include_counts'] = include_counts;

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/companies/search`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body,
    });
    return response.body;
  },
});

function hasKeys({ value }: { value: unknown }): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;
}
