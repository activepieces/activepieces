import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listOrgMembersAction = createAction({
  name: 'list_org_members',
  classification: 'SEARCH',
  displayName: 'List Organization Members',
  description: 'List all members of your organization',
  audience: 'both',
  aiMetadata: { description: 'List members of the authenticated user\'s organization, with optional limit/offset paging. Use this to discover members or look up a user ID when you only know a name or email; for a single known user ID, prefer the get-org-member action. Read-only and has no side effects.', idempotent: true },
  auth: zooAuth,
  // category: 'Organizations',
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
      path: '/org/members',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
