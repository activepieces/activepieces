import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const listLists = createAction({
  auth: villageAuth,
  name: 'list_lists',
  classification: 'SEARCH',
  displayName: 'List All Lists',
  description:
    'Get your saved lists of people or companies, optionally filtered by type or title.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the caller\'s saved lists, with optional cursor pagination, type filter (people or company), and title search. Read-only and idempotent. Use to discover list IDs and titles; use Get a list to read the items inside a specific list.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['type', 'search'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit'],
    },
  ],
  props: {
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: "Next-page cursor from the previous run's output.",
      placeholder: 'Leave empty for the first page',
      advanced: true,
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 100.',
      required: false,
      defaultValue: 20,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    type: Property.StaticDropdown({
      displayName: 'Type',
      description: 'Only lists of this type.',
      width: 'half',
      required: false,
      options: {
        options: [
          { label: 'People', value: 'people' },
          { label: 'Companies', value: 'company' },
        ],
      },
    }),
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Matches list titles.',
      width: 'half',
      required: false,
    }),
  },
  async run(context) {
    const { cursor, limit, type, search } = context.propsValue;

    const queryParams: Record<string, string> = {};
    if (cursor) queryParams['cursor'] = cursor;
    if (limit !== undefined && limit !== null) queryParams['limit'] = String(limit);
    if (type) queryParams['type'] = type;
    if (search) queryParams['search'] = search;

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `${VILLAGE_API_BASE_URL}/v2/lists`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      queryParams,
    });
    return response.body;
  },
});
