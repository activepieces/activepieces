import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const searchPeople = createAction({
  auth: villageAuth,
  name: 'search_people',
  classification: 'SEARCH',
  displayName: 'Search People',
  description:
    'Find people with a plain-language prompt, structured filters, or both.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only discovery search for people by a natural-language prompt and/or structured filters (at least one required); scope controls whether you search your network, everyone (global), or a caller-supplied candidate list. Use when you do not already have a specific profile URL — for a known person use Enrich Person instead. Cursor-paginated and safe to retry.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'query',
      display: 'section',
      label: 'What to Find',
      icon: 'users',
      props: ['info', 'prompt', 'filters'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Search Options',
      icon: 'sliders',
      props: ['scope', 'limit', 'specific_list_data'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Describe the people with a prompt, filters, or both.',
      variant: MarkdownVariant.INFO,
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'What you are looking for, in plain words.',
      placeholder: 'CTOs at SaaS companies in San Francisco',
      required: false,
    }),
    filters: Property.Json({
      displayName: 'Filters',
      description: 'Filters such as title, company or location, as JSON.',
      required: false,
    }),
    scope: Property.StaticDropdown({
      displayName: 'Scope',
      description: 'Your network first, everyone, or only a list you supply.',
      required: false,
      options: {
        options: [
          { label: 'Network', value: 'network' },
          { label: 'Global', value: 'global' },
          { label: 'Specific List', value: 'specific_list' },
        ],
      },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 100.',
      required: false,
      defaultValue: 25,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    specific_list_data: Property.Json({
      displayName: 'Specific List Data',
      description: 'The people to search within when Scope is Specific List.',
      required: false,
    }),
    mode: Property.StaticDropdown({
      displayName: 'Mode',
      description:
        'Auto picks for you. Lookup finds exact matches; Complex handles multi-step queries.',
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
      specific_list_data,
    } = context.propsValue;

    const hasPrompt = typeof prompt === 'string' && prompt.trim() !== '';
    const hasFilters = hasKeys({ value: filters });

    if (!hasPrompt && !hasFilters) {
      throw new Error('Enter a prompt, filters, or both.');
    }

    const body: Record<string, unknown> = {};
    if (hasPrompt) body['prompt'] = prompt;
    if (hasFilters) body['filters'] = filters;
    if (limit !== undefined) body['limit'] = limit;
    if (mode !== undefined) body['mode'] = mode;
    if (scope !== undefined) body['scope'] = scope;
    if (cursor) body['cursor'] = cursor;
    if (hasKeys({ value: network_filters })) body['network_filters'] = network_filters;
    if (include_counts !== undefined) body['include_counts'] = include_counts;
    if (hasKeys({ value: specific_list_data })) body['specific_list_data'] = specific_list_data;

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/people/search`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body,
    });
    return response.body;
  },
});

function hasKeys({ value }: { value: unknown }): boolean {
  return typeof value === 'object' && value !== null && Object.keys(value).length > 0;
}
