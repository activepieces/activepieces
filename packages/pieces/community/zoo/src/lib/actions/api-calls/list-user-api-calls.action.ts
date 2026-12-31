import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listUserApiCallsAction = createAction({
  name: 'list_user_api_calls',
  classification: 'SEARCH',
  displayName: 'List User API Calls',
  description: 'List API calls made by your user account',
  audience: 'both',
  aiMetadata: { description: 'List API calls in the authenticated user\'s history, with optional limit/offset paging. Use the user scope here; for calls billed to the whole organization use list-org-api-calls, and to fetch one known call use get-user-api-call. Read-only with no side effects.', idempotent: true },
  auth: zooAuth,
  // category: 'API Calls',
  propertyGroups: [{ key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit', 'offset'] }],
  props: {
    limit: Property.Number({
      displayName: 'Max Results',
      required: false,
      description: 'Returns one page at most. Empty uses Zoo\'s default.',
      width: 'half',
    }),
    offset: Property.Number({
      displayName: 'Skip',
      required: false,
      description: 'How many to pass over before the first result.',
      width: 'half',
    }),
  },
  async run({ auth, propsValue }) {
    return zooList.list({
      token: auth.secret_text,
      path: '/user/api-calls',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
