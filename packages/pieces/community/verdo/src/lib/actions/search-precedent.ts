import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { verdoAuth } from '../auth';
import { verdoRequest } from '../common/client';

export const searchPrecedent = createAction({
  auth: verdoAuth,
  name: 'search_precedent',
  displayName: 'Search Past Decisions',
  description:
    'Search the workspace decision memory for previously decided questions. Returns the most relevant past decisions.',
  props: {
    query: Property.ShortText({
      displayName: 'Search Query',
      description: 'Describe what was previously decided.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return verdoRequest({
      auth: auth as string,
      method: HttpMethod.GET,
      path: '/zapier/decisions/precedent',
      queryParams: { q: propsValue.query },
    });
  },
});
