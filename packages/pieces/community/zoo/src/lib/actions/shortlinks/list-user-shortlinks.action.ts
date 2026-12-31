import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listUserShortlinksAction = createAction({
  name: 'list_user_shortlinks',
  classification: 'SEARCH',
  displayName: 'List User Shortlinks',
  description: 'List all shortlinks for your user account',
  audience: 'both',
  aiMetadata: { description: 'List the shortlinks owned by the authenticated Zoo user, with optional limit and offset for paging. Read-only and repeatable. Use the organization shortlinks action to list links across the whole org instead of just this user.', idempotent: true },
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
      path: '/user/shortlinks',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
