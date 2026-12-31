import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { zooList } from '../../common/zoo-list';

export const listUserInvoicesAction = createAction({
  name: 'list_user_invoices',
  classification: 'SEARCH',
  displayName: 'List User Invoices',
  description: 'List all invoices for your user account',
  audience: 'both',
  aiMetadata: { description: 'List billing invoices for the authenticated user\'s own account, with optional limit and offset paging. Use for individual-user invoices; the org-level equivalent is the list organization invoices action. Read-only and idempotent.', idempotent: true },
  auth: zooAuth,
  // category: 'Payments',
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
      path: '/user/payment/invoices',
      limit: propsValue.limit,
      offset: propsValue.offset,
    });
  },
});
