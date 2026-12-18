import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const sortPeople = createAction({
  auth: villageAuth,
  name: 'sort_people',
  classification: 'READ',
  displayName: 'Sort People',
  description:
    'Rank LinkedIn profiles by how strongly you are connected to each.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only ranking of a caller-supplied set of people (LinkedIn profile URLs) by how strongly you are connected to each, ordered strongest-first. Use when you already have specific candidates and want them prioritized; to discover candidates use Search People. Pure query, safe to retry.',
    idempotent: true,
  },
  props: {
    people: Property.Array({
      displayName: 'People',
      description: 'LinkedIn profile URLs to rank, highest connection first.',
      required: true,
      defaultValue: [],
    }),
  },
  async run(context) {
    const { people } = context.propsValue;

    if (!Array.isArray(people) || people.length === 0) {
      throw new Error('At least one person URL is required.');
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/people/sort`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body: { people: people.map(String) },
    });
    return response.body;
  },
});
