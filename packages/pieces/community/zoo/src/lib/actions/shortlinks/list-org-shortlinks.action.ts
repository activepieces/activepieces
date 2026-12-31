import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listOrgShortlinksAction = createAction({
  name: 'list_org_shortlinks',
  classification: 'SEARCH',
  displayName: 'List Organization Shortlinks',
  description: 'List all shortlinks for your organization',
  audience: 'both',
  aiMetadata: { description: 'List the shortlinks belonging to the authenticated user\'s Zoo organization, with optional limit and offset for paging. Read-only and repeatable. Use the user shortlinks action to scope the list to just the current user.', idempotent: true },
  auth: zooAuth,
  // category: 'Shortlinks',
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
      path: '/org/shortlinks',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
