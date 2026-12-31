import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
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
    'Find companies with a plain-language prompt or structured filters, scored for relevance and connection. Costs 2 Village credits per 10 results.',
  audience: 'human',
  aiMetadata: {
    description:
      'Read-only discovery search for companies by a natural-language prompt or structured firmographic filters (exactly one; Village rejects both together); scope restricts to your network or searches globally. Use when you do not already have a domain or URL — for a known company use Enrich Company. Cursor-paginated. Costs 2 Village credits per 10 results, so each retry is charged again.',
    idempotent: true,
  },
  outputSchema: villageSchemas.searchCompanies,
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
      value: 'Describe the companies with a prompt or filters, not both.',
      variant: MarkdownVariant.INFO,
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'What you are looking for, in plain words. Leave empty if you use Filters.',
      placeholder: 'B2B SaaS companies in California with 50–200 employees',
      required: false,
    }),
    filters: Property.Json({
      displayName: 'Filters',
      description: 'Structured filters as JSON, such as industry, country or companySize. Leave empty if you use Prompt.',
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
      description:
        'For prompt searches. Auto picks for you; Lookup finds exact matches; Complex handles multi-step queries.',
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
      throw new Error('Enter a prompt or filters.');
    }
    if (cleanPrompt && cleanFilters !== undefined) {
      throw new Error('Village accepts either a prompt or filters, not both. Clear one of them.');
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

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies/search`,
      body,
    });
    return response;
  },
});

function hasKeys({ value }: { value: unknown }): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;
}
