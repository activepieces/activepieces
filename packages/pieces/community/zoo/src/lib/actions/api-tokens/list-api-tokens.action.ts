import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listApiTokensAction = createAction({
  name: 'list_api_tokens',
  classification: 'SEARCH',
  displayName: 'List API Tokens',
  description: 'List all API tokens for your user account',
  audience: 'both',
  aiMetadata: { description: 'List the API tokens on the authenticated user\'s account, with optional limit and offset paging. Use to enumerate tokens or find a token value to pass to the get or delete API token actions. Read-only and idempotent.', idempotent: true },
  auth: zooAuth,
  // category: 'API Tokens',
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
      path: '/user/api-tokens',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
