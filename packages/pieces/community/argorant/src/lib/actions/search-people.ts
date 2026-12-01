import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';
import { argorantProps } from '../common/props';

export const searchPeopleAction = createAction({
  auth: argorantAuth,
  name: 'search_people',
  displayName: 'Find Contacts',
  description: 'Search the Argorant B2B database by title, seniority, company and location. Returns a free preview with record IDs (no emails).',
  props: {
    ...argorantProps.searchFilterProps,
    limit: Property.Number({ displayName: 'Limit', description: '1 to 100 (default 10).', required: false, defaultValue: 10 }),
    cursor: Property.ShortText({ displayName: 'Cursor', description: 'next_cursor from a previous run, for the next page.', required: false }),
  },
  async run(context) {
    const { limit, cursor, ...filters } = context.propsValue;
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/people/search',
      query: { ...argorantProps.toSearchFilters(filters), limit: limit ?? 10, cursor },
    });
  },
});
