import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listOrgApiCallsAction = createAction({
  name: 'list_org_api_calls',
  classification: 'SEARCH',
  displayName: 'List Organization API Calls',
  description: 'List API calls made by your organization',
  audience: 'both',
  aiMetadata: { description: 'List API calls billed to the authenticated organization, with optional limit/offset paging. Use the org scope here; for calls tied to your own user use list-user-api-calls, and to fetch one known call use get-org-api-call. Read-only with no side effects.', idempotent: true },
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
      path: '/org/api-calls',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
