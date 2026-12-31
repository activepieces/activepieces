import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listServiceAccountsAction = createAction({
  name: 'list_service_accounts',
  classification: 'SEARCH',
  displayName: 'List Service Accounts',
  description: 'List all service accounts for your organization',
  audience: 'both',
  aiMetadata: { description: 'List the service accounts belonging to the organization, with optional limit and offset paging. Use to enumerate service accounts or find a token to pass to the get or delete service account actions. Read-only and idempotent.', idempotent: true },
  auth: zooAuth,
  // category: 'Service Accounts',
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
      path: '/org/service-accounts',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
